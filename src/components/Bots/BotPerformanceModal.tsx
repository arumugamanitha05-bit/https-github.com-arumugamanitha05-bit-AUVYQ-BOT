import React, { useMemo } from 'react';
import { X, TrendingUp, BarChart2, Shield, Award, Activity, AlertCircle, Clock } from 'lucide-react';
import { BotModel, CryptoTicker, Order, WalletAccount } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  calculateBotPerformanceReport,
  formatDurationMs,
} from '../../services/performanceValidationEngine';
import {
  formatColomboDateTime,
  getActiveTimeZoneLabel,
  getBotLastActivityIso,
  getBotStartedAtIso,
  getTimeZoneOffsetLabel,
} from '../../services/dateTimeService';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface BotPerformanceModalProps {
  bot: BotModel | null;
  orders?: Order[];
  wallet?: WalletAccount;
  onClose: () => void;
  tickers: CryptoTicker[];
  language?: Language;
}

export const BotPerformanceModal: React.FC<BotPerformanceModalProps> = ({
  bot,
  orders = [],
  wallet,
  onClose,
  tickers,
  language: _language = 'en',
}) => {
  const report = useMemo(() => {
    if (!bot) return null;
    return calculateBotPerformanceReport({
      bot,
      orders,
      wallet,
      tickers,
      dataCategory: 'PAPER_TRADING',
    });
  }, [bot, orders, wallet, tickers]);

  if (!bot || !report) return null;

  const gridOrders = Array.isArray(bot.activeGridOrders) ? bot.activeGridOrders.filter(Boolean) : [];
  const distributionData = gridOrders
    .filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED')
    .map((ord) => {
      const px = Number.isFinite(Number(ord.price)) ? Number(ord.price) : 0;
      const amt = Number.isFinite(Number(ord.amount)) ? Number(ord.amount) : 0;
      return {
        priceLevel: `$${px.toFixed(2)}`,
        volume: Number.isFinite(Number(ord.total)) ? Number(ord.total) : px * amt,
        type: ord.side,
      };
    });

  const winRateDisplay =
    report.winRate !== null ? `${report.winRate.toFixed(1)}%` : 'INSUFFICIENT DATA';
  const profitFactorDisplay =
    report.profitFactor === null
      ? '—'
      : report.profitFactor === Infinity
      ? '∞'
      : report.profitFactor.toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
              <BarChart2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                <span className="font-semibold text-cyan-400">{bot.strategy}</span>
                <span aria-hidden="true">·</span>
                <span>{bot.pair}</span>
                <span aria-hidden="true">·</span>
                <span>{bot.mode} Spot Paper</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold ${
                    report.validationStatus === 'POSITIVE PERFORMANCE'
                      ? 'text-emerald-400'
                      : report.validationStatus === 'NEGATIVE PERFORMANCE' ||
                        report.validationStatus === 'HIGH RISK'
                      ? 'text-red-400'
                      : 'text-amber-400'
                  }`}
                >
                  {report.validationStatus}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white truncate">
                {bot.name} — Verified Paper Performance
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-950 border border-slate-800 rounded-xl transition-colors cursor-pointer"
            aria-label="Close Performance Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {/* Bot Lifecycle Timestamps Strip (Asia/Colombo, UTC+5:30) */}
          {(() => {
            const startedAtIso = getBotStartedAtIso(bot);
            const lastActivityIso = getBotLastActivityIso(bot);
            return (
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl font-mono text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-cyan-400" />
                    <span>Bot Lifecycle Timestamps</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400">
                    {getActiveTimeZoneLabel()}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-500 block">CREATED DATE &amp; TIME</span>
                    <span className="text-slate-100 font-semibold tabular-nums">
                      {formatColomboDateTime(bot.createdTime)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">STARTED DATE &amp; TIME</span>
                    <span className={`font-semibold tabular-nums ${startedAtIso ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {startedAtIso ? formatColomboDateTime(startedAtIso) : 'Not started yet'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">LAST ACTIVITY DATE &amp; TIME</span>
                    <span className="text-cyan-300 font-semibold tabular-nums">
                      {lastActivityIso ? formatColomboDateTime(lastActivityIso) : '—'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Top Key Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[11px] font-mono text-slate-400 block">
                Net Realized PnL
              </span>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  report.netRealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {report.netRealizedPnl >= 0 ? '+' : '-'}$
                {Math.abs(report.netRealizedPnl).toFixed(2)}
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Fees: -${report.tradingFees.toFixed(2)} · Slip: -${report.slippageCost.toFixed(2)}
              </span>
            </div>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[11px] font-mono text-slate-400 block">
                Win Rate ({report.totalCompletedTrades} Closed)
              </span>
              <div className="text-xl font-bold font-mono text-cyan-400 tabular-nums mt-1">
                {winRateDisplay}
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {report.winningTrades}W / {report.losingTrades}L (Excluded: {report.excludedOpenOrdersCount} open, {report.excludedCanceledExpiredCount} canceled)
              </span>
            </div>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[11px] font-mono text-slate-400 block">
                Profit Factor
              </span>
              <div className="text-xl font-bold font-mono text-amber-300 tabular-nums mt-1">
                {profitFactorDisplay}
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Avg W +${report.averageWinningTrade.toFixed(2)} / L -${report.averageLosingTrade.toFixed(2)}
              </span>
            </div>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[11px] font-mono text-slate-400 block">
                Max Drawdown
              </span>
              <div className="text-xl font-bold font-mono text-red-400 tabular-nums mt-1">
                -{report.maxDrawdownPct.toFixed(2)}%
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                -${report.maxDrawdownUsd.toFixed(2)} peak drop · Streak {report.consecutiveWins}W / {report.consecutiveLosses}L
              </span>
            </div>
          </div>

          {report.realizedPartialPnl !== 0 && (
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-amber-300 font-semibold">
                Partial Position Realized PnL (position still open — not yet counted as completed trade):
              </span>
              <span
                className={`font-bold tabular-nums ${
                  report.realizedPartialPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {report.realizedPartialPnl >= 0 ? '+' : '-'}$
                {Math.abs(report.realizedPartialPnl).toFixed(4)} USDT
              </span>
            </div>
          )}

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Real Equity Curve */}
            <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    <span>Completed-Trade Net PnL Curve</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Derived strictly from closed Spot Paper orders (net of fees & slippage)
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-300 tabular-nums">
                  {report.equityCurve.length} points
                </span>
              </div>

              {report.equityCurve.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center border border-slate-800/80 rounded-xl p-6 space-y-2">
                  <AlertCircle className="w-6 h-6 text-slate-500" />
                  <p className="text-xs font-semibold text-slate-300">
                    INSUFFICIENT DATA — 0 completed round-trip trades
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-xs">
                    {report.buyEntriesCount > 0
                      ? `${report.buyEntriesCount} BUY entry order(s) recorded, awaiting full position close.`
                      : 'No completed trades have closed yet. Real curve renders automatically as positions close.'}
                  </p>
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={report.equityCurve}
                      margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="realPnlGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} />
                      <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#020617',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        formatter={(val: any) => [`$${Number(val).toFixed(2)}`, 'Cumulative Net PnL']}
                      />
                      <Area
                        type="monotone"
                        dataKey="cumulativeNetPnl"
                        stroke="#10b981"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#realPnlGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Active Open Limit Orders Distribution */}
            <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-cyan-400" />
                    <span>Open Order Book Reservations</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Active open/partially filled limit orders currently held by this bot
                  </p>
                </div>
                <span className="text-xs font-mono text-cyan-400 tabular-nums">
                  {distributionData.length} Open
                </span>
              </div>

              {distributionData.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center border border-slate-800/80 rounded-xl p-6 space-y-2">
                  <BarChart2 className="w-6 h-6 text-slate-500" />
                  <p className="text-xs font-semibold text-slate-300">No Active Open Orders</p>
                  <p className="text-[11px] text-slate-500 max-w-xs">
                    Reserved capital: ${report.reservedCapital.toFixed(2)} · Available allocation: $
                    {report.availableCapital.toFixed(2)} USDT
                  </p>
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={distributionData}
                      margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                    >
                      <XAxis dataKey="priceLevel" stroke="#64748b" fontSize={10} tickLine={false} />
                      <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#020617',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        formatter={(val: any) => [`$${Number(val).toFixed(2)}`, 'Order Notional']}
                      />
                      <Bar dataKey="volume" radius={[6, 6, 0, 0]}>
                        {distributionData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.type === 'BUY' ? '#10b981' : '#f43f5e'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Completed Trades Entry & Exit History (Sri Lanka Time · UTC+5:30) */}
          <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-400" />
                <span>Trade Entry &amp; Exit History ({report.completedTrades.length} Completed)</span>
              </h3>
              <span className="text-[11px] font-mono text-cyan-300">
                {getActiveTimeZoneLabel()}
              </span>
            </div>

            {report.completedTrades.length === 0 ? (
              <div className="text-xs font-mono text-slate-400 p-3 rounded-lg bg-slate-900/70 border border-slate-800">
                {bot.openPosition?.openedAt || bot.futuresPosition?.openedAt ? (
                  <span>
                    Active Position Entered:{' '}
                    <strong className="text-emerald-300">
                      {formatColomboDateTime(bot.futuresPosition?.openedAt || bot.openPosition?.openedAt)}
                    </strong>{' '}
                    ({getTimeZoneOffsetLabel()}) · Awaiting exit.
                  </span>
                ) : (
                  <span>No completed round-trip trades recorded for this bot yet.</span>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="py-2 px-2">Outcome</th>
                      <th className="py-2 px-2">Entry → Exit</th>
                      <th className="py-2 px-2">Entry Date &amp; Time (SL)</th>
                      <th className="py-2 px-2">Exit Date &amp; Time (SL)</th>
                      <th className="py-2 px-2 text-right">Duration</th>
                      <th className="py-2 px-2 text-right">Net PnL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {[...report.completedTrades].reverse().slice(0, 25).map((tr) => (
                      <tr key={tr.id} className="hover:bg-slate-900/60">
                        <td className="py-2 px-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            tr.outcome === 'WIN'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          }`}>
                            {tr.outcome}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-slate-200 tabular-nums whitespace-nowrap">
                          ${tr.entryPrice.toLocaleString()} → ${tr.exitPrice.toLocaleString()}
                        </td>
                        <td className="py-2 px-2 text-cyan-200 tabular-nums whitespace-nowrap">
                          {formatColomboDateTime(tr.openedAt)}
                        </td>
                        <td className="py-2 px-2 text-slate-200 tabular-nums whitespace-nowrap">
                          {formatColomboDateTime(tr.closedAt)}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDurationMs(tr.durationMs)}
                        </td>
                        <td className={`py-2 px-2 text-right font-bold tabular-nums whitespace-nowrap ${
                          tr.netRealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}>
                          {tr.netRealizedPnl >= 0 ? '+' : '-'}${Math.abs(tr.netRealizedPnl).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Capital & Duration Footer */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4 font-mono text-xs tabular-nums">
            <div className="flex items-center gap-2 text-slate-300">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>
                Allocated: <strong className="text-white">${report.totalAllocatedCapital.toFixed(2)}</strong> · Reserved:{' '}
                <strong className="text-amber-300">${report.reservedCapital.toFixed(2)}</strong> · Available:{' '}
                <strong className="text-cyan-300">${report.availableCapital.toFixed(2)}</strong> USDT
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Shield className="w-4 h-4 text-cyan-400" />
              <span>
                Duration: <strong className="text-white">{formatDurationMs(report.totalTradingDurationMs)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Award className="w-4 h-4 text-amber-400" />
              <span>
                Unrealized:{' '}
                <strong className={report.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {report.unrealizedPnl >= 0 ? '+' : '-'}${Math.abs(report.unrealizedPnl).toFixed(2)}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-4">
          <span className="text-[11px] font-mono text-slate-500">
            Historical Demo / Live trading data · Actual fills may experience spread & slippage · Profit is never guaranteed
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Close Analytics
          </button>
        </div>
      </div>
    </div>
  );
};
