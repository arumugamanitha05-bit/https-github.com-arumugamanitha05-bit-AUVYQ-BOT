import React, { useMemo, useState } from 'react';
import {
  X,
  FileText,
  Copy,
  Check,
  Download,
  Bot,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Activity,
} from 'lucide-react';
import { BotModel, CryptoTicker, DailyLossProtection, Mode, Order } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  buildTodayBotReport,
  formatTodayBotReportText,
} from '../../services/dailyBotReportService';

interface TodayBotReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  bots: BotModel[];
  orders: Order[];
  tickers: CryptoTicker[];
  mode: Mode;
  dailyLossProtection?: DailyLossProtection;
  language?: Language;
}

export const TodayBotReportModal: React.FC<TodayBotReportModalProps> = ({
  isOpen,
  onClose,
  bots,
  orders,
  tickers,
  mode,
  dailyLossProtection,
  language = 'ta',
}) => {
  const [reportLang, setReportLang] = useState<'ta' | 'en'>(language === 'en' ? 'ta' : 'ta');
  const [modeScope, setModeScope] = useState<Mode | 'ALL'>(mode);
  const [copied, setCopied] = useState(false);

  const report = useMemo(
    () =>
      buildTodayBotReport({
        bots,
        orders,
        tickers,
        modeScope,
        dailyLossProtection,
      }),
    [bots, orders, tickers, modeScope, dailyLossProtection]
  );

  if (!isOpen) return null;

  const isTa = reportLang === 'ta';

  const handleCopyReport = async () => {
    const text = formatTodayBotReportText(report, reportLang);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard permission blocked
    }
  };

  const handleDownloadReport = () => {
    const text = formatTodayBotReportText(report, reportLang);
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `auvyq_today_bot_report_${report.todayKey}_${reportLang}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore sandbox download restriction
    }
  };

  const formatSignedUsd = (v: number) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                <span className="text-cyan-400 font-bold">{report.todayKey}</span>
                <span>·</span>
                <span>{modeScope === 'ALL' ? 'ALL MODES' : `${modeScope} MODE`}</span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-white truncate">
                {isTa
                  ? 'இன்றைய பாட் செயல்பாட்டு அறிக்கை (Bot Running Today)'
                  : "Today's Bot Running Report"}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Filter */}
            <div className="flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setModeScope(mode)}
                className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                  modeScope === mode
                    ? 'bg-slate-800 text-white font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
              <button
                type="button"
                onClick={() => setModeScope('ALL')}
                className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                  modeScope === 'ALL'
                    ? 'bg-slate-800 text-white font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isTa ? 'அனைத்தும்' : 'ALL'}
              </button>
            </div>

            {/* Tamil / EN Switch */}
            <div className="flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setReportLang('ta')}
                className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                  isTa ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                தமிழ்
              </button>
              <button
                type="button"
                onClick={() => setReportLang('en')}
                className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                  !isTa ? 'bg-cyan-500/20 text-cyan-300 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyReport}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isTa ? 'நகலெடுக்கப்பட்டது' : 'Copied') : isTa ? 'நகலெடு' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReport}
              className="px-2.5 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTa ? 'பதிவிறக்கு' : 'Download'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white bg-slate-950 border border-slate-800 rounded-lg transition-colors cursor-pointer"
              aria-label="Close Today Bot Report"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* KPI Summary Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
              <div className="text-[11px] font-mono text-slate-400">
                {isTa ? 'இயங்கும் பாட்கள்' : 'Running Bots'}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold font-mono text-emerald-400">
                  {report.runningBotsCount}
                </span>
                <span className="text-xs font-mono text-slate-500">
                  / {report.totalBots} {isTa ? 'மொத்தம்' : 'total'}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {isTa
                  ? `நிறுத்தம்: ${report.pausedBotsCount} · Open: ${report.openPositionsCount}`
                  : `Paused: ${report.pausedBotsCount} · Open Pos: ${report.openPositionsCount}`}
              </div>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
              <div className="text-[11px] font-mono text-slate-400">
                {isTa ? 'இன்றைய வர்த்தகங்கள்' : "Today's Executions"}
              </div>
              <div className="mt-1 text-xl font-extrabold font-mono text-white">
                {report.todayTotalExecutions}
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-400">
                {isTa
                  ? `Buy: ${report.todayBuyEntries} · வெற்றி: ${report.todayWins} · நஷ்டம்: ${report.todayLosses}`
                  : `Buy: ${report.todayBuyEntries} · ${report.todayWins}W / ${report.todayLosses}L`}
              </div>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
              <div className="text-[11px] font-mono text-slate-400">
                {isTa ? 'இன்றைய Realized PnL' : "Today's Realized PnL"}
              </div>
              <div
                className={`mt-1 text-xl font-extrabold font-mono flex items-center gap-1.5 ${
                  report.todayRealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {report.todayRealizedPnl >= 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <TrendingDown className="w-4 h-4" />
                )}
                <span>{formatSignedUsd(report.todayRealizedPnl)}</span>
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-400">
                {isTa
                  ? `கட்டணம் (Fees): $${report.todayFeesPaid.toFixed(2)}`
                  : `Fees Paid: $${report.todayFeesPaid.toFixed(2)}`}
              </div>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
              <div className="text-[11px] font-mono text-slate-400">
                {isTa ? 'Open Position PnL + பாதுகாப்பு' : 'Open PnL & Risk Guard'}
              </div>
              <div
                className={`mt-1 text-xl font-extrabold font-mono ${
                  report.totalUnrealizedPnl >= 0 ? 'text-cyan-300' : 'text-rose-400'
                }`}
              >
                {formatSignedUsd(report.totalUnrealizedPnl)}
              </div>
              <div className="mt-1 text-[11px] font-mono flex items-center gap-1">
                <ShieldAlert
                  className={`w-3.5 h-3.5 ${
                    report.circuitBreaker.isTripped ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                />
                <span className={report.circuitBreaker.isTripped ? 'text-rose-300 font-bold' : 'text-slate-400'}>
                  {isTa ? 'இன்றைய நஷ்டம்' : 'Day Losses'}:{' '}
                  {report.circuitBreaker.currentDayLosses}/{report.circuitBreaker.maxLossesPerDay}
                </span>
              </div>
            </div>
          </div>

          {/* Circuit Breaker Alert Strip */}
          {report.circuitBreaker.isTripped && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  {isTa
                    ? 'தினசரி 3 நஷ்ட பாதுகாப்பு (Circuit Breaker) இயக்கத்தில் உள்ளது'
                    : 'Daily 3-Loss Circuit Breaker is Currently Tripped'}
                </div>
                <p className="text-rose-300/90 mt-0.5">
                  {isTa
                    ? 'புதிய Buy வர்த்தகங்கள் நிறுத்தப்பட்டுள்ளன. ஏற்கனவே திறந்திருக்கும் Spot Position-கள் இருந்தால் அவற்றின் Take-Profit / Stop-Loss தொடர்ந்து கண்காணிக்கப்படும்.'
                    : 'New bot entries are paused, while any existing open Spot positions remain protected by their TP/SL checks.'}
                </p>
              </div>
            </div>
          )}

          {/* Per-Bot Table / Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>
                  {isTa
                    ? `பாட் வாரியான இன்றைய நிலை (${report.botRows.length})`
                    : `Per-Bot Running Breakdown (${report.botRows.length})`}
                </span>
              </h3>
              {report.todayWinRatePercent !== null && (
                <span className="text-xs font-mono text-emerald-300">
                  {isTa ? 'இன்றைய வெற்றி விகிதம்' : 'Today Win Rate'}:{' '}
                  {report.todayWinRatePercent.toFixed(1)}%
                </span>
              )}
            </div>

            {report.botRows.length === 0 ? (
              <div className="p-8 text-center bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                <Bot className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-300">
                  {isTa
                    ? `${modeScope} பிரிவில் இன்று பாட்கள் எதுவும் இல்லை.`
                    : `No bots found in ${modeScope} scope.`}
                </p>
                <p className="text-xs text-slate-500">
                  {isTa
                    ? 'முழு வரலாற்றையும் பார்க்க மேலே "ALL / அனைத்தும்" mode-ஐத் தேர்ந்தெடுக்கவும்.'
                    : 'Switch the scope to ALL above to inspect bots across Paper, Demo, and Live modes.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.botRows.map((row) => {
                  const statusLabel = isTa
                    ? row.status === 'RUNNING'
                      ? 'இயங்குகிறது'
                      : row.status === 'PAUSED'
                      ? 'நிறுத்தப்பட்டது'
                      : 'முடிந்தது'
                    : row.status;

                  return (
                    <div
                      key={row.botId}
                      className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              row.status === 'RUNNING'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : row.status === 'PAUSED'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {statusLabel}
                          </span>
                          <span className="text-sm font-bold text-white truncate">{row.name}</span>
                          <span className="text-xs font-mono text-cyan-300">{row.pair}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                            {row.strategy} · {row.mode}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-xs font-mono">
                          <span className="text-slate-400">
                            {isTa ? 'முதலீடு' : 'Cap'}: ${row.investmentAmount.toFixed(0)}
                          </span>
                          <span
                            className={`font-bold ${
                              row.todayRealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isTa ? 'இன்று' : 'Today'}: {formatSignedUsd(row.todayRealizedPnl)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-slate-300">
                        <div>
                          <span className="text-slate-500">{isTa ? 'இன்றைய வர்த்தகம்' : 'Today Trades'}: </span>
                          <span className="font-bold text-white">{row.todayTradesCount}</span>
                          <span className="text-slate-400 ml-1">
                            ({row.todayWins}W / {row.todayLosses}L)
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">{isTa ? 'மொத்த வர்த்தகம்' : 'All-Time'}: </span>
                          <span className="font-bold text-white">{row.allTimeTrades}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{isTa ? 'மொத்த PnL' : 'Total PnL'}: </span>
                          <span className={row.allTimePnL >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {formatSignedUsd(row.allTimePnL)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">{isTa ? 'Active Orders' : 'Active Orders'}: </span>
                          <span className="font-bold text-cyan-300">{row.activeOrdersCount}</span>
                        </div>
                      </div>

                      {row.openPosition && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-cyan-950/30 border border-cyan-800/40 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
                          <span className="text-cyan-200">
                            {isTa ? 'திறந்த நிலை (Open Position)' : 'Open Position'}:{' '}
                            {row.openPosition.quantity.toFixed(6)} @ ${row.openPosition.entryPrice.toFixed(4)}
                          </span>
                          <span
                            className={`font-bold ${
                              row.openPosition.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isTa ? 'தற்போதைய P&L' : 'Unrealized'}:{' '}
                            {formatSignedUsd(row.openPosition.unrealizedPnl)}
                          </span>
                        </div>
                      )}

                      {row.pauseReason && row.status === 'PAUSED' && (
                        <div className="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-800/40 rounded px-2.5 py-1">
                          {isTa ? 'நிறுத்தப்பட்ட காரணம்: ' : 'Pause Reason: '}
                          {row.pauseReason}
                        </div>
                      )}

                      {row.lastLogMessage && (
                        <div className="text-[11px] text-slate-400 truncate">
                          <span className="text-slate-500 font-mono">
                            {row.lastLogTime ? `[${row.lastLogTime}] ` : ''}
                          </span>
                          {row.lastLogMessage}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
