import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  BotModel,
  CryptoTicker,
  DataSourceCategory,
  IsolatedTestWalletState,
  Order,
  PerformanceDateRange,
  StrategyType,
  StrategyValidationReport,
  ValidationStatus,
  WalletAccount,
} from '../../types/trading';
import {
  MIN_VALIDATED_COMPLETED_TRADES,
  buildStrategyValidationReports,
  findBestValidatedStrategy,
  formatDurationMs,
} from '../../services/performanceValidationEngine';

export interface StrategyComparisonTableProps {
  /** Pre-computed strategy validation reports (used when parent controls filters). */
  reports?: StrategyValidationReport[];
  /** Raw inputs used when rendered standalone inside BotDashboard. */
  bots?: BotModel[];
  orders?: Order[];
  wallet?: WalletAccount;
  tickers?: CryptoTicker[];
  testWalletState?: IsolatedTestWalletState;
  dateRange?: PerformanceDateRange;
  onDateRangeChange?: (range: PerformanceDateRange) => void;
  dataCategory?: DataSourceCategory;
  scopeLabel?: string;
  onSelectStrategyFilter?: (strategy: StrategyType) => void;
}

type SortKey =
  | 'strategy'
  | 'closed'
  | 'winRate'
  | 'netPnl'
  | 'fees'
  | 'slippage'
  | 'profitFactor'
  | 'maxDrawdown';

const DATE_RANGES: PerformanceDateRange[] = ['7D', '30D', '60D', '90D'];

function getValidationStatusTextClass(status: ValidationStatus): string {
  switch (status) {
    case 'POSITIVE PERFORMANCE':
      return 'text-emerald-400';
    case 'NEGATIVE PERFORMANCE':
    case 'HIGH RISK':
      return 'text-red-400';
    case 'UNDER OBSERVATION':
      return 'text-cyan-400';
    case 'INSUFFICIENT DATA':
    default:
      return 'text-amber-400';
  }
}

export const StrategyComparisonTable: React.FC<StrategyComparisonTableProps> = ({
  reports,
  bots = [],
  orders = [],
  wallet,
  tickers = [],
  testWalletState,
  dateRange: controlledDateRange,
  onDateRangeChange,
  dataCategory = 'PAPER_TRADING',
  scopeLabel,
  onSelectStrategyFilter,
}) => {
  const [internalDateRange, setInternalDateRange] = useState<PerformanceDateRange>('30D');
  const [internalScope, setInternalScope] = useState<'MAIN_PAPER' | 'TEST_WALLET'>('MAIN_PAPER');
  const [sortKey, setSortKey] = useState<SortKey>('netPnl');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedStrategy, setExpandedStrategy] = useState<StrategyType | null>(null);

  const activeDateRange = controlledDateRange ?? internalDateRange;
  const isExternallyControlled = Array.isArray(reports);

  const handleDateRangeSelect = (next: PerformanceDateRange) => {
    if (onDateRangeChange) {
      onDateRangeChange(next);
    } else {
      setInternalDateRange(next);
    }
  };

  const computedReports = useMemo(() => {
    if (reports) return reports;
    const useTest = Boolean(testWalletState) && internalScope === 'TEST_WALLET';
    const targetBots = useTest && testWalletState ? testWalletState.bots : bots;
    const targetOrders = useTest && testWalletState ? testWalletState.orders : orders;
    const targetWallet = useTest && testWalletState ? testWalletState.wallet : wallet;
    return buildStrategyValidationReports({
      bots: targetBots,
      orders: targetOrders,
      wallet: targetWallet,
      tickers,
      dateRange: activeDateRange,
      dataCategory,
    });
  }, [reports, bots, orders, wallet, tickers, testWalletState, internalScope, activeDateRange, dataCategory]);

  const bestValidated = useMemo(
    () => findBestValidatedStrategy(computedReports),
    [computedReports]
  );

  const sortedReports = useMemo(() => {
    const list = [...computedReports];
    const dir = sortDir === 'asc' ? 1 : -1;

    const getNumericVal = (item: StrategyValidationReport, key: SortKey): number => {
      switch (key) {
        case 'closed':
          return item.totalCompletedTrades;
        case 'winRate':
          return item.winRate ?? -1;
        case 'netPnl':
          return item.totalCompletedTrades === 0 ? -Infinity : item.netRealizedPnl;
        case 'fees':
          return item.tradingFees;
        case 'slippage':
          return item.slippageCost;
        case 'profitFactor':
          if (item.profitFactor === null) return -1;
          return item.profitFactor === Infinity ? Number.MAX_SAFE_INTEGER : item.profitFactor;
        case 'maxDrawdown':
          return item.maxDrawdownPct;
        default:
          return 0;
      }
    };

    list.sort((a, b) => {
      if (sortKey === 'strategy') {
        return a.label.localeCompare(b.label) * dir;
      }
      // Keep non-empty samples ranked cleanly above 0-trade rows when sorting desc
      if (sortDir === 'desc' && sortKey === 'netPnl') {
        if (a.totalCompletedTrades === 0 && b.totalCompletedTrades > 0) return 1;
        if (b.totalCompletedTrades === 0 && a.totalCompletedTrades > 0) return -1;
      }
      const va = getNumericVal(a, sortKey);
      const vb = getNumericVal(b, sortKey);
      if (va === vb) return b.totalCompletedTrades - a.totalCompletedTrades;
      return (va - vb) * dir;
    });

    return list;
  }, [computedReports, sortKey, sortDir]);

  const toggleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === 'strategy' || nextKey === 'maxDrawdown' ? 'asc' : 'desc');
    }
  };

  const activeScopeText =
    scopeLabel ||
    (testWalletState && internalScope === 'TEST_WALLET' ? '$100 TEST WALLET' : 'Main Paper');

  const renderSortButton = (label: string, key: SortKey, alignRight: boolean = true) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className={`inline-flex items-center gap-1 font-semibold transition-colors cursor-pointer ${
        alignRight ? 'justify-end w-full' : ''
      } ${sortKey === key ? 'text-cyan-300' : 'text-slate-400 hover:text-white'}`}
    >
      <span>{label}</span>
      <ArrowDownUp className="w-3 h-3 opacity-70 shrink-0" />
    </button>
  );

  return (
    <section
      aria-label="Strategy Performance Comparison Table"
      className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
            <span className="text-cyan-400 font-semibold">Strategy Comparison</span>
            <span aria-hidden="true">·</span>
            <span>{activeScopeText}</span>
            <span aria-hidden="true">·</span>
            <span>{activeDateRange} Window</span>
            <span aria-hidden="true">·</span>
            <span>
              {bestValidated
                ? `Validated Leader: ${bestValidated.label} (+$${bestValidated.netRealizedPnl.toFixed(2)})`
                : `Leader: INSUFFICIENT DATA (min ${MIN_VALIDATED_COMPLETED_TRADES} closed Paper trades)`}
            </span>
          </div>
          <h3 className="text-sm font-bold text-white mt-1">
            Strategy-Wise Performance &amp; Validation Status Comparison
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isExternallyControlled && testWalletState && (
            <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
              <button
                type="button"
                onClick={() => setInternalScope('MAIN_PAPER')}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  internalScope === 'MAIN_PAPER'
                    ? 'bg-slate-800 text-white font-bold border border-slate-700'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Main Paper
              </button>
              <button
                type="button"
                onClick={() => setInternalScope('TEST_WALLET')}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  internalScope === 'TEST_WALLET'
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                $100 TEST WALLET
              </button>
            </div>
          )}

          {(!isExternallyControlled || onDateRangeChange) && (
            <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
              {DATE_RANGES.map((dr) => (
                <button
                  key={dr}
                  type="button"
                  onClick={() => handleDateRangeSelect(dr)}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeDateRange === dr
                      ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {dr}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400">
              <th className="py-3 px-4">{renderSortButton('Strategy', 'strategy', false)}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Closed (W/L)', 'closed')}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Win Rate', 'winRate')}</th>
              <th className="py-3 px-3 text-right font-semibold">Gross P / L</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Fees', 'fees')}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Slippage', 'slippage')}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Net PnL', 'netPnl')}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Profit Factor', 'profitFactor')}</th>
              <th className="py-3 px-3 text-right">{renderSortButton('Max DD', 'maxDrawdown')}</th>
              <th className="py-3 px-4 font-semibold">Validation Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {sortedReports.map((sr) => {
              const isExpanded = expandedStrategy === sr.strategy;
              return (
                <React.Fragment key={sr.strategy}>
                  <tr
                    className="hover:bg-slate-800/30 transition-colors cursor-pointer"
                    onClick={() =>
                      setExpandedStrategy((prev) => (prev === sr.strategy ? null : sr.strategy))
                    }
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 text-slate-500 shrink-0" aria-hidden="true">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-white">{sr.label}</div>
                          <div className="text-[11px] text-slate-500">
                            {sr.strategy} · {sr.botsCount} bot{sr.botsCount === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-200">
                      <div>{sr.totalCompletedTrades}</div>
                      <div className="text-[11px] text-slate-500">
                        {sr.winningTrades}W / {sr.losingTrades}L
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right text-cyan-400">
                      {sr.winRate !== null ? `${sr.winRate.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {sr.totalCompletedTrades === 0 ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <>
                          <div className="text-emerald-400">+${sr.grossProfit.toFixed(2)}</div>
                          <div className="text-[11px] text-red-400">-${sr.grossLoss.toFixed(2)}</div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-300">
                      ${sr.tradingFees.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-300">
                      ${sr.slippageCost.toFixed(2)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        sr.netRealizedPnl > 0
                          ? 'text-emerald-400'
                          : sr.netRealizedPnl < 0
                          ? 'text-red-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {sr.totalCompletedTrades === 0
                        ? '—'
                        : `${sr.netRealizedPnl >= 0 ? '+' : '-'}$${Math.abs(sr.netRealizedPnl).toFixed(2)}`}
                    </td>
                    <td className="py-3 px-3 text-right text-amber-300">
                      {sr.profitFactor === null
                        ? '—'
                        : sr.profitFactor === Infinity
                        ? '∞'
                        : sr.profitFactor.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right text-red-400">
                      {sr.totalCompletedTrades === 0 ? '—' : `-${sr.maxDrawdownPct.toFixed(2)}%`}
                    </td>
                    <td className="py-3 px-4">
                      <div className={`font-bold ${getValidationStatusTextClass(sr.validationStatus)}`}>
                        {sr.validationStatus}
                      </div>
                      <div
                        className="text-[11px] text-slate-400 max-w-xs truncate"
                        title={sr.reasons[0] || ''}
                      >
                        {sr.reasons[0] || 'No completed sample yet'}
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-slate-950/60">
                      <td colSpan={10} className="px-6 py-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                          <div className="space-y-1">
                            <div className="text-slate-400 font-semibold">
                              Trade Quality &amp; Exposure
                            </div>
                            <div className="text-slate-300">
                              Avg Win: +${sr.averageWinningTrade.toFixed(2)} · Avg Loss: -$
                              {sr.averageLosingTrade.toFixed(2)}
                            </div>
                            <div className="text-slate-300">
                              Max Streaks: {sr.consecutiveWins}W / {sr.consecutiveLosses}L ·
                              Duration: {formatDurationMs(sr.totalTradingDurationMs)}
                            </div>
                            <div className="text-slate-400">
                              Partial PnL: ${sr.realizedPartialPnl.toFixed(2)} · Unrealized: $
                              {sr.unrealizedPnl.toFixed(2)} · Alloc: $
                              {sr.totalAllocatedCapital.toFixed(2)}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-slate-400 font-semibold">
                              Multi-Window Consistency (7D / 30D / 60D / 90D)
                            </div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300">
                              <span>
                                7D:{' '}
                                {sr.periodConsistency.netPnl7d !== null
                                  ? `${sr.periodConsistency.netPnl7d >= 0 ? '+' : '-'}$${Math.abs(
                                      sr.periodConsistency.netPnl7d
                                    ).toFixed(2)} (${sr.periodConsistency.trades7d})`
                                  : 'INSUFFICIENT (0)'}
                              </span>
                              <span>
                                30D:{' '}
                                {sr.periodConsistency.netPnl30d !== null
                                  ? `${sr.periodConsistency.netPnl30d >= 0 ? '+' : '-'}$${Math.abs(
                                      sr.periodConsistency.netPnl30d
                                    ).toFixed(2)} (${sr.periodConsistency.trades30d})`
                                  : 'INSUFFICIENT (0)'}
                              </span>
                              <span>
                                60D:{' '}
                                {sr.periodConsistency.netPnl60d !== null
                                  ? `${sr.periodConsistency.netPnl60d >= 0 ? '+' : '-'}$${Math.abs(
                                      sr.periodConsistency.netPnl60d
                                    ).toFixed(2)} (${sr.periodConsistency.trades60d})`
                                  : 'INSUFFICIENT (0)'}
                              </span>
                              <span>
                                90D:{' '}
                                {sr.periodConsistency.netPnl90d !== null
                                  ? `${sr.periodConsistency.netPnl90d >= 0 ? '+' : '-'}$${Math.abs(
                                      sr.periodConsistency.netPnl90d
                                    ).toFixed(2)} (${sr.periodConsistency.trades90d})`
                                  : 'INSUFFICIENT (0)'}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5 flex flex-col justify-between">
                            <div>
                              <div className="text-slate-400 font-semibold">
                                Validation Basis ({sr.classification})
                              </div>
                              <div className="text-slate-300">
                                {sr.reasons.join(' ') || 'Insufficient completed sample size.'}
                              </div>
                            </div>
                            {onSelectStrategyFilter && sr.isSpotSupported && (
                              <div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectStrategyFilter(sr.strategy);
                                  }}
                                  className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                                >
                                  Filter Active {sr.strategy} Bots
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <span>
          Completed Spot Paper round-trip trades only (OPEN, PENDING, CANCELED, EXPIRED &amp; unmatched BUY entries excluded)
        </span>
        <span>Historical Paper metrics · Future profits not guaranteed</span>
      </div>
    </section>
  );
};
