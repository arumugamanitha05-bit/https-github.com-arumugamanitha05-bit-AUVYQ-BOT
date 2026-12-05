import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Download,
  Pause,
  Play,
  RotateCcw,
  Shield,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BotModel,
  CryptoTicker,
  DataSourceCategory,
  IsolatedTestWalletState,
  Order,
  PerformanceDateRange,
  ValidationStatus,
  WalletAccount,
} from '../../types/trading';
import {
  MIN_VALIDATED_COMPLETED_TRADES,
  buildAllBotsPerformanceReports,
  buildStrategyValidationReports,
  findBestValidatedStrategy,
  formatDurationMs,
  runDataIntegrityCheck,
} from '../../services/performanceValidationEngine';
import {
  exportTestWalletBackupJson,
  getTestWalletCapitalBreakdown,
} from '../../services/testWalletService';
import { calculateWalletEquitySummary } from '../../services/walletAccountingEngine';
import { StrategyComparisonTable } from './StrategyComparisonTable';

interface ValidationPerformancePanelProps {
  mainWallet: WalletAccount;
  mainBots: BotModel[];
  mainOrders: Order[];
  tickers: CryptoTicker[];
  testWalletState: IsolatedTestWalletState;
  onToggleTestBot: (botId: string) => void;
  onClearTestSafetyPause: () => void;
  onResetTestWallet: () => void;
  onTriggerTestTick: () => void;
}

const DATE_RANGES: PerformanceDateRange[] = ['7D', '30D', '60D', '90D'];

function getStatusColorClass(status: ValidationStatus): string {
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

function downloadJsonFile(filename: string, content: string) {
  try {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch {
    // ignore download restriction in sandbox
  }
}

export const ValidationPerformancePanel: React.FC<ValidationPerformancePanelProps> = ({
  mainWallet,
  mainBots,
  mainOrders,
  tickers,
  testWalletState,
  onToggleTestBot,
  onClearTestSafetyPause,
  onResetTestWallet,
  onTriggerTestTick,
}) => {
  const [walletScope, setWalletScope] = useState<'TEST_WALLET' | 'MAIN_PAPER'>('TEST_WALLET');
  const [dataCategory, setDataCategory] = useState<DataSourceCategory>('PAPER_TRADING');
  const [dateRange, setDateRange] = useState<PerformanceDateRange>('30D');
  const [confirmResetTestWallet, setConfirmResetTestWallet] = useState<boolean>(false);

  const scopedWallet = walletScope === 'TEST_WALLET' ? testWalletState.wallet : mainWallet;
  const scopedBots = walletScope === 'TEST_WALLET' ? testWalletState.bots : mainBots;
  const scopedOrders = walletScope === 'TEST_WALLET' ? testWalletState.orders : mainOrders;

  const testBreakdown = useMemo(
    () => getTestWalletCapitalBreakdown(testWalletState),
    [testWalletState]
  );

  const testEquity = useMemo(
    () => calculateWalletEquitySummary(testWalletState.wallet, tickers),
    [testWalletState.wallet, tickers]
  );

  const botReports = useMemo(
    () =>
      buildAllBotsPerformanceReports({
        bots: scopedBots,
        orders: scopedOrders,
        wallet: scopedWallet,
        tickers,
        dateRange,
        dataCategory,
      }),
    [scopedBots, scopedOrders, scopedWallet, tickers, dateRange, dataCategory]
  );

  const strategyReports = useMemo(
    () =>
      buildStrategyValidationReports({
        bots: scopedBots,
        orders: scopedOrders,
        wallet: scopedWallet,
        tickers,
        dateRange,
        dataCategory,
      }),
    [scopedBots, scopedOrders, scopedWallet, tickers, dateRange, dataCategory]
  );

  const bestValidatedStrategy = useMemo(
    () => findBestValidatedStrategy(strategyReports),
    [strategyReports]
  );

  const integrityReport = useMemo(
    () =>
      runDataIntegrityCheck({
        bots: scopedBots,
        orders: scopedOrders,
        wallet: scopedWallet,
        tickers,
      }),
    [scopedBots, scopedOrders, scopedWallet, tickers]
  );

  // Portfolio-level equity curve across completed trades in active scope/filter
  const portfolioEquitySeries = useMemo(() => {
    const allTrades = botReports
      .flatMap((r) => r.completedTrades)
      .sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));

    if (allTrades.length === 0) return [];
    const startCap =
      walletScope === 'TEST_WALLET'
        ? testWalletState.initialBalanceUsdt
        : scopedWallet.initialDeposit > 0
        ? scopedWallet.initialDeposit
        : 50000;

    let equity = startCap;
    let peak = startCap;
    let cumNet = 0;

    return allTrades.map((t) => {
      equity = Number((equity + t.netRealizedPnl).toFixed(4));
      cumNet = Number((cumNet + t.netRealizedPnl).toFixed(4));
      if (equity > peak) peak = equity;
      const ddUsd = Math.max(0, peak - equity);
      const ddPct = peak > 0 ? Number(((ddUsd / peak) * 100).toFixed(2)) : 0;
      const d = new Date(t.closedAt);
      const label = Number.isNaN(d.getTime())
        ? t.closedAt
        : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return {
        label,
        equity: Number(equity.toFixed(2)),
        cumulativeNetPnl: Number(cumNet.toFixed(2)),
        drawdownPct: -ddPct,
      };
    });
  }, [botReports, walletScope, testWalletState.initialBalanceUsdt, scopedWallet.initialDeposit]);

  const strategyBarData = useMemo(
    () =>
      strategyReports
        .filter((s) => s.isSpotSupported)
        .map((s) => ({
          strategy: s.strategy.replace('_MOMENTUM', '').replace('REAL_SMART_', 'SMART_'),
          netPnl: Number(s.netRealizedPnl.toFixed(2)),
          trades: s.totalCompletedTrades,
        })),
    [strategyReports]
  );

  const totals = useMemo(() => {
    const completed = botReports.reduce((s, r) => s + r.totalCompletedTrades, 0);
    const wins = botReports.reduce((s, r) => s + r.winningTrades, 0);
    const losses = botReports.reduce((s, r) => s + r.losingTrades, 0);
    const netPnl = botReports.reduce((s, r) => s + r.netRealizedPnl, 0);
    const fees = botReports.reduce((s, r) => s + r.tradingFees, 0);
    const slippage = botReports.reduce((s, r) => s + r.slippageCost, 0);
    const partial = botReports.reduce((s, r) => s + r.realizedPartialPnl, 0);
    return {
      completed,
      wins,
      losses,
      netPnl,
      fees,
      slippage,
      partial,
      winRate: completed > 0 ? (wins / completed) * 100 : null,
    };
  }, [botReports]);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
            <span className="text-cyan-400 font-semibold">Crypto Spot Paper Validation</span>
            <span aria-hidden="true">·</span>
            <span>Real Orders, Fees & Order-Book Slippage Only</span>
            <span aria-hidden="true">·</span>
            <span>Min {MIN_VALIDATED_COMPLETED_TRADES} Completed Trades Required</span>
          </div>
          <h2 className="text-lg font-bold text-white mt-1">
            Performance Measurement & Strategy Validation
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Wallet Scope Switcher */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
            <button
              type="button"
              onClick={() => setWalletScope('TEST_WALLET')}
              className={`px-3 py-1.5 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                walletScope === 'TEST_WALLET'
                  ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              $100 TEST WALLET
            </button>
            <button
              type="button"
              onClick={() => setWalletScope('MAIN_PAPER')}
              className={`px-3 py-1.5 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                walletScope === 'MAIN_PAPER'
                  ? 'bg-slate-800 text-white font-bold border border-slate-700'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Main Paper Wallet
            </button>
          </div>

          {/* Date Range Filter */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
            {DATE_RANGES.map((dr) => (
              <button
                key={dr}
                type="button"
                onClick={() => setDateRange(dr)}
                className={`px-2.5 py-1.5 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dateRange === dr
                    ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {dr}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Data Source Segregation Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
          <span className="text-slate-400 mr-1">Data Category:</span>
          <button
            type="button"
            onClick={() => setDataCategory('PAPER_TRADING')}
            className={`px-3 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
              dataCategory === 'PAPER_TRADING'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-semibold'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Paper Trading (Live Validation)
          </button>
          <button
            type="button"
            onClick={() => setDataCategory('BACKTEST')}
            className={`px-3 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
              dataCategory === 'BACKTEST'
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Backtest Results (Separated)
          </button>
          <button
            type="button"
            onClick={() => setDataCategory('HISTORICAL_IMPORTED')}
            className={`px-3 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
              dataCategory === 'HISTORICAL_IMPORTED'
                ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 font-semibold'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            Historical / Non-Paper Audit
          </button>
        </div>

        <span className="text-[11px] font-mono text-slate-400">
          {dataCategory === 'PAPER_TRADING'
            ? 'Validating Paper Trading orders only (Backtest & Demo/Live excluded)'
            : dataCategory === 'BACKTEST'
            ? 'Backtest simulation runs are isolated in the Backtest tab and never count as live Paper validation'
            : 'Historical imported / legacy non-Paper audit records kept separate from active Paper validation'}
        </span>
      </div>

      {/* ISOLATED $100 TEST WALLET PANEL */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="font-bold text-emerald-400">TEST WALLET · $100 USDT ISOLATED</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">Crypto Spot Paper Only</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">No Real Deposits / Withdrawals</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">User Main Wallet Untouched</span>
            </div>
            <h3 className="text-base font-bold text-white mt-1">
              Isolated $100 Test Wallet & Bot Capital Sandbox
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTriggerTestTick}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-mono font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Evaluate Test Tick</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadJsonFile(
                  `auvyq-test-wallet-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  exportTestWalletBackupJson(testWalletState)
                )
              }
              className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-mono font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Backup</span>
            </button>

            {!confirmResetTestWallet ? (
              <button
                type="button"
                onClick={() => setConfirmResetTestWallet(true)}
                className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-amber-300 border border-slate-800 text-xs font-mono font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Test Wallet</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetTestWallet();
                    setConfirmResetTestWallet(false);
                  }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Confirm Reset ($100) + Backup
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetTestWallet(false)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 4 Summary Metrics for $100 TEST WALLET */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
            <span className="text-slate-400 block">TEST WALLET Balance</span>
            <span className="text-base font-bold text-white mt-0.5 block">
              ${testBreakdown.totalCashUsdt.toFixed(2)} USDT
            </span>
            <span className="text-[11px] text-slate-400">
              Avail ${testBreakdown.availableUsdt.toFixed(2)} · Res ${testBreakdown.reservedUsdt.toFixed(2)}
            </span>
          </div>

          <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
            <span className="text-slate-400 block">Total Test Equity</span>
            <span className="text-base font-bold text-cyan-400 mt-0.5 block">
              ${testEquity.totalEquity.toFixed(2)} USDT
            </span>
            <span className="text-[11px] text-slate-400">
              Spot Value ${testEquity.spotMarketValue.toFixed(2)} · Fees -${testWalletState.wallet.totalFeesPaid.toFixed(2)}
            </span>
          </div>

          <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
            <span className="text-slate-400 block">Unallocated Reserve Floor</span>
            <span className="text-base font-bold text-emerald-400 mt-0.5 block">
              ${testBreakdown.unallocatedReserveFloorUsdt.toFixed(2)} USDT
            </span>
            <span className="text-[11px] text-slate-400">
              {testBreakdown.unallocatedReserveIntact
                ? 'Protected · Locked from bot orders'
                : 'Reserve floor breached'}
            </span>
          </div>

          <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
            <span className="text-slate-400 block">3-Loss Safety Guard</span>
            <span
              className={`text-base font-bold mt-0.5 block ${
                testWalletState.protection.isCircuitBreakerTripped
                  ? 'text-red-400'
                  : 'text-emerald-400'
              }`}
            >
              {testWalletState.protection.isCircuitBreakerTripped
                ? 'PAUSED (Safety Stop)'
                : `Active (${testWalletState.protection.consecutiveLosses}/${testWalletState.protection.consecutiveLossLimit} loss streak)`}
            </span>
            {testWalletState.protection.isCircuitBreakerTripped ? (
              <button
                type="button"
                onClick={onClearTestSafetyPause}
                className="text-[11px] text-amber-300 underline cursor-pointer mt-0.5"
              >
                Clear safety pause
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">
                Pauses test bots after 3 consecutive losses
              </span>
            )}
          </div>
        </div>

        {/* Bot A ($40) & Bot B ($30) Explicit Start/Pause Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {testWalletState.bots.map((tb) => {
            const cap =
              tb.id === testBreakdown.botA.botId ? testBreakdown.botA : testBreakdown.botB;
            const isRunning = tb.status === 'RUNNING';
            return (
              <div
                key={tb.id}
                className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="text-cyan-400 font-semibold">{tb.strategy}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300">{tb.pair}</span>
                    <span aria-hidden="true">·</span>
                    <span className={isRunning ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      {isRunning ? 'RUNNING' : 'PAUSED'}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white truncate">{tb.name}</div>
                  <div className="text-xs font-mono text-slate-400 tabular-nums">
                    Allocated: <strong className="text-white">${cap.allocatedUsdt.toFixed(2)}</strong> · Committed:{' '}
                    <strong className="text-amber-300">${cap.committedUsdt.toFixed(2)}</strong> · Remaining:{' '}
                    <strong className="text-emerald-400">${cap.remainingUsdt.toFixed(2)}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleTestBot(tb.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-colors flex items-center gap-1.5 border whitespace-nowrap shrink-0 cursor-pointer ${
                    isRunning
                      ? 'bg-amber-950/50 border-amber-700 text-amber-300 hover:bg-amber-900/60'
                      : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-slate-950'
                  }`}
                >
                  {isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Bot</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Bot</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Strip for Selected Wallet & Window */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] text-slate-400 block">Completed Trades ({dateRange})</span>
          <span className="text-xl font-bold text-white mt-1 block">{totals.completed}</span>
          <span className="text-[11px] text-slate-400">
            {totals.wins}W / {totals.losses}L
          </span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] text-slate-400 block">Win Rate</span>
          <span className="text-xl font-bold text-cyan-400 mt-1 block">
            {totals.winRate !== null ? `${totals.winRate.toFixed(1)}%` : 'INSUFFICIENT'}
          </span>
          <span className="text-[11px] text-slate-400">Full closes only</span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] text-slate-400 block">Net Realized PnL</span>
          <span
            className={`text-xl font-bold mt-1 block ${
              totals.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {totals.netPnl >= 0 ? '+' : '-'}${Math.abs(totals.netPnl).toFixed(2)}
          </span>
          <span className="text-[11px] text-slate-400">
            Partial open PnL: {totals.partial >= 0 ? '+' : '-'}${Math.abs(totals.partial).toFixed(2)}
          </span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] text-slate-400 block">Fees & Simulated Slippage</span>
          <span className="text-xl font-bold text-amber-300 mt-1 block">
            -${(totals.fees + totals.slippage).toFixed(2)}
          </span>
          <span className="text-[11px] text-slate-400">
            Fees ${totals.fees.toFixed(2)} · Slip ${totals.slippage.toFixed(2)}
          </span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl col-span-2 sm:col-span-1">
          <span className="text-[11px] text-slate-400 block">Validated Spot Leader</span>
          <span className="text-sm font-bold text-white mt-1 block truncate">
            {bestValidatedStrategy ? bestValidatedStrategy.label : 'INSUFFICIENT DATA'}
          </span>
          <span className="text-[11px] text-slate-400">
            {bestValidatedStrategy
              ? `+$${bestValidatedStrategy.netRealizedPnl.toFixed(2)} (${bestValidatedStrategy.totalCompletedTrades} trades)`
              : `Requires ≥ ${MIN_VALIDATED_COMPLETED_TRADES} Paper trades`}
          </span>
        </div>
      </div>

      {/* Strategy-Wise Performance & Validation Table */}
      <StrategyComparisonTable
        reports={strategyReports}
        dateRange={dateRange}
        scopeLabel={walletScope === 'TEST_WALLET' ? '$100 TEST WALLET' : 'Main Paper'}
      />

      {/* Per-Bot Performance Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Per-Bot Performance Breakdown ({botReports.length} bots)
          </h3>
          <span className="text-xs font-mono text-slate-400">
            OPEN, PENDING, CANCELED, EXPIRED, and BUY entries are excluded from completed trade counts
          </span>
        </div>

        {botReports.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-slate-400">
            No bots found in selected wallet scope.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400">
                  <th className="py-3 px-4 font-semibold">Bot</th>
                  <th className="py-3 px-3 font-semibold text-right">Closed (W/L)</th>
                  <th className="py-3 px-3 font-semibold text-right">Gross P / L</th>
                  <th className="py-3 px-3 font-semibold text-right">Fees / Slip</th>
                  <th className="py-3 px-3 font-semibold text-right">Net / Partial / Unrl</th>
                  <th className="py-3 px-3 font-semibold text-right">Alloc / Avail / Res</th>
                  <th className="py-3 px-3 font-semibold text-right">Avg W / Avg L</th>
                  <th className="py-3 px-3 font-semibold text-right">PF / MaxDD</th>
                  <th className="py-3 px-3 font-semibold text-right">Streaks / Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {botReports.map((br) => (
                  <tr key={br.botId} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{br.botName}</div>
                      <div className="text-[11px] text-slate-400">
                        {br.strategy} · {br.pair} ·{' '}
                        <span className={getStatusColorClass(br.validationStatus)}>
                          {br.validationStatus}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-white font-semibold">
                        {br.totalCompletedTrades} ({br.winningTrades}W/{br.losingTrades}L)
                      </div>
                      <div className="text-[11px] text-cyan-400">
                        {br.winRate !== null ? `${br.winRate.toFixed(1)}% WR` : 'INSUFFICIENT'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-emerald-400">+${br.grossProfit.toFixed(2)}</div>
                      <div className="text-red-400">-${br.grossLoss.toFixed(2)}</div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-slate-300">Fee ${br.tradingFees.toFixed(2)}</div>
                      <div className="text-slate-400">Slip ${br.slippageCost.toFixed(2)}</div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className={br.netRealizedPnl >= 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        Net {br.netRealizedPnl >= 0 ? '+' : '-'}${Math.abs(br.netRealizedPnl).toFixed(2)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Part ${br.realizedPartialPnl.toFixed(2)} · Unrl ${br.unrealizedPnl.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-white">${br.totalAllocatedCapital.toFixed(2)}</div>
                      <div className="text-[11px] text-slate-400">
                        Av ${br.availableCapital.toFixed(2)} · Rs ${br.reservedCapital.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-emerald-400">+${br.averageWinningTrade.toFixed(2)}</div>
                      <div className="text-red-400">-${br.averageLosingTrade.toFixed(2)}</div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-amber-300">
                        PF {br.profitFactor === null ? '—' : br.profitFactor === Infinity ? '∞' : br.profitFactor.toFixed(2)}
                      </div>
                      <div className="text-red-400">-{br.maxDrawdownPct.toFixed(2)}% DD</div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="text-slate-200">
                        {br.consecutiveWins}W / {br.consecutiveLosses}L
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatDurationMs(br.totalTradingDurationMs)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Charts: Net PnL by Strategy, Real Equity Curve & Drawdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-cyan-400" />
              <span>Net PnL by Strategy</span>
            </h4>
            <span className="text-[11px] font-mono text-slate-400">{dateRange}</span>
          </div>
          {totals.completed === 0 ? (
            <div className="h-52 flex items-center justify-center text-center text-xs font-mono text-slate-500 border border-slate-800 rounded-lg p-4">
              INSUFFICIENT DATA — No completed Paper trades in {dateRange}
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={strategyBarData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <XAxis dataKey="strategy" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#020617',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(val: any) => [`$${Number(val).toFixed(2)}`, 'Net PnL']}
                  />
                  <Bar dataKey="netPnl" radius={[4, 4, 0, 0]}>
                    {strategyBarData.map((item, idx) => (
                      <Cell key={idx} fill={item.netPnl >= 0 ? '#10b981' : '#ef4444'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Realized Equity Curve</span>
            </h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {portfolioEquitySeries.length} closes
            </span>
          </div>
          {portfolioEquitySeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-center text-xs font-mono text-slate-500 border border-slate-800 rounded-lg p-4">
              INSUFFICIENT DATA — Equity curve renders from actual completed Paper trades only
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={portfolioEquitySeries} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="valEquityGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#020617',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(val: any) => [`$${Number(val).toFixed(2)}`, 'Equity']}
                  />
                  <Area
                    type="monotone"
                    dataKey="equity"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#valEquityGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-red-400" />
              <span>Drawdown Chart (%)</span>
            </h4>
            <span className="text-[11px] font-mono text-slate-400">Peak-to-Trough</span>
          </div>
          {portfolioEquitySeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-center text-xs font-mono text-slate-500 border border-slate-800 rounded-lg p-4">
              INSUFFICIENT DATA — Drawdown renders from closed trade equity drops
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={portfolioEquitySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="valDdGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#020617',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(val: any) => [`${Number(val).toFixed(2)}%`, 'Drawdown']}
                  />
                  <Area
                    type="monotone"
                    dataKey="drawdownPct"
                    stroke="#ef4444"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#valDdGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Data Integrity & Ledger Reconciliation Checker */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {integrityReport.status === 'CLEAN' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            )}
            <h3 className="text-sm font-bold text-white">
              Read-Only Data Integrity & Ledger Reconciliation Check
            </h3>
          </div>
          <span
            className={`text-xs font-mono font-bold ${
              integrityReport.status === 'CLEAN' ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {integrityReport.status} · Wallet Ledger: {integrityReport.walletReconciliationStatus}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400 tabular-nums">
          <span>Orders Inspected: {integrityReport.summary.totalOrdersInspected}</span>
          <span>Ledger Entries: {integrityReport.summary.ledgerEntriesCount}</span>
          <span>Duplicate Orders: {integrityReport.summary.duplicateOrdersCount}</span>
          <span>Unmatched Exits: {integrityReport.summary.unmatchedExitOrdersCount}</span>
          <span>Incomplete Orders: {integrityReport.summary.incompleteOrdersCount}</span>
          <span>Unresolved Discrepancies: {integrityReport.summary.unresolvedDiscrepanciesCount}</span>
        </div>

        {integrityReport.issues.length > 0 ? (
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            {integrityReport.issues.slice(0, 8).map((issue, idx) => (
              <div
                key={`${issue.code}_${idx}`}
                className="text-xs font-mono p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-start justify-between gap-3"
              >
                <div>
                  <span
                    className={`font-bold mr-2 ${
                      issue.severity === 'ERROR'
                        ? 'text-red-400'
                        : issue.severity === 'WARN'
                        ? 'text-amber-400'
                        : 'text-cyan-400'
                    }`}
                  >
                    [{issue.severity} · {issue.code}]
                  </span>
                  <span className="text-slate-300">{issue.message}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-mono text-slate-400">
            All completed trades match order history and wallet ledger entries with zero duplicate fills, unmatched fees, or unexplained balance differences.
          </p>
        )}
      </div>
    </div>
  );
};
