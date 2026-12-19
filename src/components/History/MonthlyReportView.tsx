import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Search,
  Bot,
  Activity,
  TrendingUp,
  TrendingDown,
  X,
  CalendarDays,
  Target,
  ShieldAlert,
} from 'lucide-react';
import { BotModel, CryptoTicker, Order } from '../../types/trading';
import { ExternalTradeRecord } from '../../types/navigation';
import { Language } from '../../services/languageService';
import {
  loadScannerSingleBotState,
  ScannerSingleBotState,
} from '../../services/scannerSingleBotEngine';
import {
  buildMonthlyClearReport,
  downloadCSVContent,
  formatMonthLabel,
  generateMonthlyBotsCSVContent,
  generateMonthlyFullCSVContent,
  generateMonthlySignalToSlCSVContent,
  generateMonthlyTradesCSVContent,
  getCurrentColomboMonthKey,
  listAvailableReportMonths,
  MonthlyReportModeFilter,
} from '../../services/monthlyReportService';

export type MonthlyReportSectionTab = 'bots' | 'signal-to-sl' | 'trades';

interface MonthlyReportPanelProps {
  bots: BotModel[];
  orders: Order[];
  tickers?: CryptoTicker[];
  externalTrades?: ExternalTradeRecord[];
  scannerState?: ScannerSingleBotState | null;
  userId?: string | null;
  language?: Language;
  initialSection?: MonthlyReportSectionTab;
  initialModeFilter?: MonthlyReportModeFilter;
  onShowToast?: (msg: string) => void;
}

function fmtUsd(val: number, signed = false): string {
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!signed) return `$${abs}`;
  return `${val >= 0 ? '+' : '-'}$${abs}`;
}

function fmtPx(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: val < 1 ? 4 : 2,
    maximumFractionDigits: val < 0.01 ? 6 : 4,
  })}`;
}

export const MonthlyReportPanel: React.FC<MonthlyReportPanelProps> = ({
  bots,
  orders,
  tickers = [],
  externalTrades = [],
  scannerState,
  userId,
  language = 'en',
  initialSection = 'signal-to-sl',
  initialModeFilter = 'ALL',
  onShowToast,
}) => {
  const isTa = language === 'ta';
  const resolvedScanner = useMemo(
    () => scannerState ?? loadScannerSingleBotState(userId),
    [scannerState, userId]
  );

  const availableMonths = useMemo(
    () =>
      listAvailableReportMonths({
        orders,
        bots,
        scannerTrades: resolvedScanner?.trades,
        externalTrades,
      }),
    [orders, bots, resolvedScanner, externalTrades]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => availableMonths[0] || getCurrentColomboMonthKey()
  );
  const [modeFilter, setModeFilter] = useState<MonthlyReportModeFilter>(initialModeFilter);
  const [activeTab, setActiveTab] = useState<MonthlyReportSectionTab>(initialSection);
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveMonth = availableMonths.includes(selectedMonth)
    ? selectedMonth
    : availableMonths[0] || getCurrentColomboMonthKey();

  const report = useMemo(
    () =>
      buildMonthlyClearReport({
        monthKey: effectiveMonth,
        modeFilter,
        bots,
        orders,
        tickers,
        scannerState: resolvedScanner,
        externalTrades,
      }),
    [effectiveMonth, modeFilter, bots, orders, tickers, resolvedScanner, externalTrades]
  );

  const q = searchQuery.trim().toLowerCase();

  const filteredBots = useMemo(() => {
    if (!q) return report.botSummaries;
    return report.botSummaries.filter(
      (b) =>
        b.botName.toLowerCase().includes(q) ||
        b.pair.toLowerCase().includes(q) ||
        b.strategy.toLowerCase().includes(q) ||
        b.mode.toLowerCase().includes(q)
    );
  }, [report.botSummaries, q]);

  const filteredSignals = useMemo(() => {
    if (!q) return report.signalToSlRows;
    return report.signalToSlRows.filter(
      (s) =>
        s.symbol.toLowerCase().includes(q) ||
        s.botOrEngineName.toLowerCase().includes(q) ||
        s.finalStatus.toLowerCase().includes(q) ||
        s.slStage.toLowerCase().includes(q) ||
        s.signalReason.toLowerCase().includes(q)
    );
  }, [report.signalToSlRows, q]);

  const filteredTrades = useMemo(() => {
    if (!q) return report.tradeRows;
    return report.tradeRows.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        t.sourceLabel.toLowerCase().includes(q) ||
        t.exitStage.toLowerCase().includes(q) ||
        t.reason.toLowerCase().includes(q) ||
        t.tradeId.toLowerCase().includes(q)
    );
  }, [report.tradeRows, q]);

  const handleDownloadFullCsv = () => {
    const csv = generateMonthlyFullCSVContent(report);
    const filename = `AUVYQ_Monthly_Clear_Report_${report.monthKey}_${report.modeFilter}.csv`;
    downloadCSVContent(csv, filename);
    onShowToast?.(
      isTa
        ? `✅ ${report.monthLabel} முழு Monthly CSV (${filename}) பதிவிறக்கப்பட்டது!`
        : `Downloaded ${filename}`
    );
  };

  const handleDownloadSectionCsv = () => {
    let csv = '';
    let suffix = '';
    if (activeTab === 'bots') {
      csv = generateMonthlyBotsCSVContent(report);
      suffix = 'Bots';
    } else if (activeTab === 'signal-to-sl') {
      csv = generateMonthlySignalToSlCSVContent(report);
      suffix = 'Signal_to_SL';
    } else {
      csv = generateMonthlyTradesCSVContent(report);
      suffix = 'Trades';
    }
    const filename = `AUVYQ_${report.monthKey}_${suffix}_${report.modeFilter}.csv`;
    downloadCSVContent(csv, filename);
    onShowToast?.(
      isTa
        ? `✅ ${suffix} Monthly CSV (${filename}) பதிவிறக்கப்பட்டது!`
        : `Downloaded ${filename}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
            <span className="text-emerald-400 font-semibold">
              {isTa ? 'மாதாந்திர முழு அறிக்கை' : 'MONTHLY CLEAR REPORT'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{report.monthLabel}</span>
            <span aria-hidden="true">·</span>
            <span>SL UTC+5:30</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
            {isTa
              ? 'Bot, Trade & Signal-to-SL மாதாந்திர CSV அறிக்கை'
              : 'Bot, Trade & Signal-to-SL Monthly Report'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
            <CalendarDays className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <select
              aria-label="Report Month"
              value={effectiveMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent text-xs font-mono text-white focus:outline-none cursor-pointer"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk} className="bg-slate-950 text-white">
                  {formatMonthLabel(mk)} ({mk})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
            {(['ALL', 'PAPER', 'DEMO', 'LIVE', 'SIGNAL_ONLY'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  modeFilter === m
                    ? 'bg-slate-800 text-white font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m === 'SIGNAL_ONLY' ? 'SIGNAL' : m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadSectionCsv}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {activeTab === 'bots'
                ? 'Bots CSV'
                : activeTab === 'signal-to-sl'
                ? 'Signal-to-SL CSV'
                : 'Trades CSV'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadFullCsv}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {isTa ? 'முழு Monthly CSV பதிவிறக்கு' : 'Download Full Monthly CSV'}
            </span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs font-mono text-slate-400">
            {isTa ? 'மாதாந்திர பாட்கள்' : 'Monthly Bots'}
          </div>
          <div className="text-xl font-bold font-mono text-white tabular-nums">
            {report.totalBotsCount} {isTa ? 'பாட்கள்' : 'Bots'}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            {report.activeBotsCount} Running · {report.entriesCount} Entries
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs font-mono text-slate-400">
            {isTa ? 'வர்த்தகங்கள் & வெற்றி விகிதம்' : 'Trades & Win Rate'}
          </div>
          <div className="text-xl font-bold font-mono text-white tabular-nums">
            {report.winRatePct !== null ? `${report.winRatePct.toFixed(1)}%` : '0.0%'}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            <span className="text-emerald-400">{report.winsCount}W</span>
            <span className="text-slate-600"> / </span>
            <span className="text-rose-400">{report.lossesCount}L</span>
            <span className="text-slate-500"> · {report.totalTradesCount} Total</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs font-mono text-slate-400">
            {isTa ? 'Signal → TP / SL நிலை' : 'Signals · TP Hits · SL'}
          </div>
          <div className="text-xl font-bold font-mono text-cyan-300 tabular-nums">
            {report.signalsCount} {isTa ? 'சிக்னல்கள்' : 'Signals'}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            <span className="text-emerald-400">{report.tpHitsCount} TP</span>
            <span className="text-slate-600"> · </span>
            <span className="text-rose-400">{report.slHitsCount} SL</span>
            <span className="text-slate-500"> · {report.openSignalsCount} Open</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs font-mono text-slate-400">
            {isTa ? 'மாதாந்திர நிகர லாபம் (PnL)' : 'Monthly Realized PnL'}
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums flex items-center gap-1.5 ${
              report.realizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {report.realizedPnlUsd >= 0 ? (
              <TrendingUp className="w-4 h-4 shrink-0" />
            ) : (
              <TrendingDown className="w-4 h-4 shrink-0" />
            )}
            <span>{fmtUsd(report.realizedPnlUsd, true)}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            Fees: {fmtUsd(report.totalFeesUsd)} · Vol: {fmtUsd(report.totalVolumeUsd)}
          </div>
        </div>
      </div>

      {/* Section Tabs + Search */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('signal-to-sl')}
              className={`px-3 py-1.5 rounded text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'signal-to-sl'
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>Signal to SL ({report.signalToSlRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bots')}
              className={`px-3 py-1.5 rounded text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'bots'
                  ? 'bg-slate-800 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Bot Summary ({report.botSummaries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trades')}
              className={`px-3 py-1.5 rounded text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'trades'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>All Trades ({report.tradeRows.length})</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isTa ? 'Pair / Bot / SL தேடு...' : 'Filter symbol, bot, TP/SL...'}
              className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-full sm:w-64"
            />
          </div>
        </div>

        {/* SECTION A: SIGNAL TO SL LIFECYCLE */}
        {activeTab === 'signal-to-sl' && (
          <div className="overflow-x-auto">
            {filteredSignals.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-slate-400 space-y-2 border border-slate-800 rounded-lg bg-slate-950">
                <ShieldAlert className="w-6 h-6 text-slate-500 mx-auto" />
                <p>
                  {isTa
                    ? `${report.monthLabel} மாதத்திற்கு Signal-to-SL பதிவுகள் இன்னும் இல்லை.`
                    : `No Signal-to-SL lifecycles recorded for ${report.monthLabel} (${modeFilter}).`}
                </p>
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 whitespace-nowrap">Signal Time (SL)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Source / Bot</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Pair / Side</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Entry</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">TP1</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">TP2</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">TP3</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">SL &amp; Stage</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Exit</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Net PnL</th>
                    <th className="py-2.5 pl-3 text-right whitespace-nowrap">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {filteredSignals.map((sig) => {
                    const isWin = sig.outcome === 'WIN';
                    const isLoss = sig.outcome === 'LOSS';
                    return (
                      <tr key={sig.signalId} className="hover:bg-slate-800/35 transition-colors">
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                          {sig.signalTimeSl}
                        </td>
                        <td className="py-2.5 px-3 text-white font-semibold max-w-[180px] truncate">
                          <div>{sig.botOrEngineName}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {sig.source} · {sig.mode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="text-white font-semibold">{sig.symbol}</span>
                          <div className="text-[10px] text-cyan-300">
                            {sig.side} · {sig.leverage}x
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200 whitespace-nowrap">
                          {fmtPx(sig.entryPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className={sig.tp1Hit ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                            {fmtPx(sig.tp1Price)}
                          </span>
                          {sig.tp1Hit && <div className="text-[10px] text-emerald-400">HIT</div>}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className={sig.tp2Hit ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                            {fmtPx(sig.tp2Price)}
                          </span>
                          {sig.tp2Hit && <div className="text-[10px] text-emerald-400">HIT</div>}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className={sig.tp3Hit ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                            {fmtPx(sig.tp3Price)}
                          </span>
                          {sig.tp3Hit && <div className="text-[10px] text-emerald-400">HIT</div>}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span
                            className={
                              sig.slStage === 'STOP_LOSS_HIT'
                                ? 'text-rose-400 font-bold'
                                : sig.slStage === 'BREAKEVEN_SL_HIT' || sig.slStage === 'MOVED_TO_BE' || sig.slStage === 'LOCKED_AT_TP1'
                                ? 'text-cyan-300'
                                : 'text-slate-300'
                            }
                          >
                            {fmtPx(sig.slPrice)}
                          </span>
                          <div className="text-[10px] text-slate-400">{sig.slStage}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-300">
                          <div>{fmtPx(sig.finalExitPrice)}</div>
                          {sig.finalExitTimeSl && (
                            <div className="text-[10px] text-slate-500">{sig.finalExitTimeSl}</div>
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                            sig.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {fmtUsd(sig.netPnlUsd, true)}
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              isWin
                                ? 'text-emerald-400'
                                : isLoss
                                ? 'text-rose-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {sig.finalStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* SECTION B: BOT MONTHLY BREAKDOWN */}
        {activeTab === 'bots' && (
          <div className="overflow-x-auto">
            {filteredBots.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-slate-400 border border-slate-800 rounded-lg bg-slate-950">
                {isTa
                  ? `${report.monthLabel} மாதத்திற்கு பாட் விவரங்கள் இல்லை.`
                  : `No bots matched ${report.monthLabel} (${modeFilter}).`}
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 whitespace-nowrap">Bot Name</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Pair / Mode</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">TP / SL Rule</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Cap</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Trades (W/L)</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">TP / SL Hits</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Fees</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Realized PnL</th>
                    <th className="py-2.5 pl-3 text-right whitespace-nowrap">Open Unrealized</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {filteredBots.map((b) => (
                    <tr key={b.botId} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-2.5 pr-3 text-white font-semibold max-w-[200px] truncate">
                        <div>{b.botName}</div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          {b.strategy} · {b.status}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="text-cyan-300 font-semibold">{b.pair}</span>
                        <div className="text-[10px] text-slate-400">
                          {b.marketType} · {b.mode} · {b.leverage}x
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                        <div>{b.tpConfigLabel}</div>
                        <div className="text-[10px] text-rose-400">{b.slConfigLabel}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200 whitespace-nowrap">
                        {fmtUsd(b.investmentUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="text-white">{b.monthTrades}</span>
                        <div className="text-[10px]">
                          <span className="text-emerald-400">{b.monthWins}W</span>
                          <span className="text-slate-600">/</span>
                          <span className="text-rose-400">{b.monthLosses}L</span>
                          {b.monthWinRatePct !== null && ` (${b.monthWinRatePct.toFixed(0)}%)`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="text-emerald-400">{b.monthTpHits} TP</span>
                        <span className="text-slate-600"> / </span>
                        <span className="text-rose-400">{b.monthSlHits} SL</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-300 whitespace-nowrap">
                        {fmtUsd(b.monthFeesUsd)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                          b.monthRealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtUsd(b.monthRealizedPnlUsd, true)}
                      </td>
                      <td
                        className={`py-2.5 pl-3 text-right font-semibold whitespace-nowrap ${
                          b.openUnrealizedPnlUsd >= 0 ? 'text-cyan-300' : 'text-rose-400'
                        }`}
                      >
                        {b.openEntryPrice !== null ? fmtUsd(b.openUnrealizedPnlUsd, true) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* SECTION C: ALL MONTHLY TRADES & ORDERS */}
        {activeTab === 'trades' && (
          <div className="overflow-x-auto">
            {filteredTrades.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-slate-400 border border-slate-800 rounded-lg bg-slate-950">
                {isTa
                  ? `${report.monthLabel} மாதத்திற்கு வர்த்தக பதிவுகள் எதுவும் இல்லை.`
                  : `No trades or orders recorded in ${report.monthLabel} (${modeFilter}).`}
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 whitespace-nowrap">Time (SL)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Bot / Engine</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Pair / Side</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Stage</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Exec Price</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Notional</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Fee</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">PnL</th>
                    <th className="py-2.5 pl-3 whitespace-nowrap">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {filteredTrades.map((tr) => (
                    <tr key={tr.tradeId} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">{tr.dateSl}</td>
                      <td className="py-2.5 px-3 text-white font-semibold max-w-[170px] truncate">
                        <div>{tr.sourceLabel}</div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          {tr.marketType} · {tr.mode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="text-white font-semibold">{tr.symbol}</span>
                        <div className="text-[10px] text-cyan-300">
                          {tr.side} · {tr.orderType}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            tr.exitStage === 'STOP_LOSS'
                              ? 'text-rose-400'
                              : tr.exitStage.startsWith('TP') || tr.exitStage === 'TAKE_PROFIT'
                              ? 'text-emerald-400'
                              : tr.exitStage === 'BREAKEVEN_SL'
                              ? 'text-cyan-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {tr.exitStage}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200 whitespace-nowrap">
                        {fmtPx(tr.price)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300 whitespace-nowrap">
                        {fmtUsd(tr.notionalUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-300 whitespace-nowrap">
                        {fmtUsd(tr.feeUsd)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                          tr.pnlUsd > 0
                            ? 'text-emerald-400'
                            : tr.pnlUsd < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {tr.pnlUsd !== 0 ? fmtUsd(tr.pnlUsd, true) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-400 max-w-[240px] truncate">
                        {tr.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface MonthlyReportModalProps extends MonthlyReportPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MonthlyReportModal: React.FC<MonthlyReportModalProps> = ({
  isOpen,
  onClose,
  ...panelProps
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-6xl w-full max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-900 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <span className="text-sm sm:text-base font-bold text-white">
              {panelProps.language === 'ta'
                ? 'மாதாந்திர அறிக்கை · Bot, Trade & Signal-to-SL (CSV)'
                : 'Monthly Clear Report · Bot, Trade & Signal-to-SL (CSV)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Monthly Report"
            className="p-2 text-slate-400 hover:text-white bg-slate-950 border border-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          <MonthlyReportPanel {...panelProps} />
        </div>
      </div>
    </div>
  );
};
