import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Play,
  Square,
  TrendingUp,
  TrendingDown,
  Server,
  History,
  Send,
  Pencil,
  Check,
  X,
  Trash2,
} from 'lucide-react';
import { Mode } from '../../types/trading';
import {
  BotSubMode,
  ExternalPlatformConnectionConfig,
  ExternalTradeRecord,
} from '../../types/navigation';
import { Language } from '../../services/languageService';
import {
  MT5_INSTRUMENTS,
  calculateMt5FloatingPnl,
  roundAmount,
} from '../../services/externalPlatformService';

interface Mt5BotWorkspaceProps {
  subMode: BotSubMode;
  onSelectSubMode: (sub: BotSubMode) => void;
  balances: Record<Mode, number>;
  configs: Record<Mode, ExternalPlatformConnectionConfig>;
  trades: ExternalTradeRecord[];
  language?: Language;
  onUpdateBalance: (mode: Mode, amount: number) => void;
  onUpdateConfig: (mode: Mode, patch: Partial<ExternalPlatformConnectionConfig>) => void;
  onOpenTrade: (trade: Omit<ExternalTradeRecord, 'id' | 'openedAt' | 'status' | 'pnl'>) => void;
  onCloseTrade: (tradeId: string, exitPrice: number) => void;
  onClearHistory: () => void;
  onSendTelegramSignal?: (subject: string, htmlMessage: string) => void;
  onNotify: (msg: string) => void;
}

export const Mt5BotWorkspace: React.FC<Mt5BotWorkspaceProps> = ({
  subMode,
  onSelectSubMode,
  balances,
  configs,
  trades,
  language = 'en',
  onUpdateBalance,
  onUpdateConfig,
  onOpenTrade,
  onCloseTrade,
  onClearHistory,
  onSendTelegramSignal,
  onNotify,
}) => {
  const activeMode: Mode = subMode === 'HISTORY' ? 'PAPER' : subMode;
  const currentConfig = configs[activeMode] || {};
  const [selectedSymbol, setSelectedSymbol] = useState(MT5_INSTRUMENTS[0].symbol);
  const [lotSize, setLotSize] = useState<string>(String(currentConfig.defaultLotSize ?? 0.1));
  const [marginUsd, setMarginUsd] = useState<string>(String(currentConfig.defaultRiskUsd ?? 100));
  const [stopLossPips, setStopLossPips] = useState<string>('25');
  const [takeProfitPips, setTakeProfitPips] = useState<string>('55');
  const [leverage, setLeverage] = useState<string>('100');
  const [livePrices, setLivePrices] = useState<Record<string, number>>(() =>
    Object.fromEntries(MT5_INSTRUMENTS.map((q) => [q.symbol, q.basePrice]))
  );
  const [editingBal, setEditingBal] = useState(false);
  const [balInput, setBalInput] = useState('');
  const [historyModeFilter, setHistoryModeFilter] = useState<'ALL' | Mode>('ALL');

  // Subtle realistic tick movement for MT5 quotes while active
  useEffect(() => {
    const timer = setInterval(() => {
      setLivePrices((prev) => {
        const next: Record<string, number> = {};
        for (const inst of MT5_INSTRUMENTS) {
          const cur = prev[inst.symbol] || inst.basePrice;
          const jitter = (Math.random() - 0.495) * inst.pipSize * 4;
          next[inst.symbol] = Math.max(inst.pipSize, roundAmount(cur + jitter, inst.pipSize < 0.01 ? 5 : 2));
        }
        return next;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const instrument = useMemo(
    () => MT5_INSTRUMENTS.find((i) => i.symbol === selectedSymbol) || MT5_INSTRUMENTS[0],
    [selectedSymbol]
  );

  const currentPrice = livePrices[instrument.symbol] || instrument.basePrice;
  const mt5Trades = useMemo(() => trades.filter((t) => t.platform === 'MT5'), [trades]);
  const openTrades = useMemo(
    () =>
      mt5Trades.filter(
        (t) => t.status === 'OPEN' && (subMode === 'HISTORY' || t.mode === activeMode)
      ),
    [mt5Trades, subMode, activeMode]
  );
  const settledTrades = useMemo(
    () =>
      mt5Trades.filter(
        (t) =>
          t.status === 'SETTLED' &&
          (historyModeFilter === 'ALL' || t.mode === historyModeFilter)
      ),
    [mt5Trades, historyModeFilter]
  );

  // Auto-settle SL/TP hits for open MT5 trades
  useEffect(() => {
    openTrades.forEach((tr) => {
      const px = livePrices[tr.pair];
      if (!px) return;
      if (tr.direction === 'BUY') {
        if (tr.takeProfit && px >= tr.takeProfit) onCloseTrade(tr.id, tr.takeProfit);
        else if (tr.stopLoss && px <= tr.stopLoss) onCloseTrade(tr.id, tr.stopLoss);
      } else if (tr.direction === 'SELL') {
        if (tr.takeProfit && px <= tr.takeProfit) onCloseTrade(tr.id, tr.takeProfit);
        else if (tr.stopLoss && px >= tr.stopLoss) onCloseTrade(tr.id, tr.stopLoss);
      }
    });
  }, [livePrices, openTrades, onCloseTrade]);

  const handlePlaceMt5Order = (direction: 'BUY' | 'SELL') => {
    const parsedLots = Math.max(0.01, parseFloat(lotSize) || 0.1);
    const parsedMargin = Math.max(10, parseFloat(marginUsd) || 100);
    const slDist = (parseFloat(stopLossPips) || 25) * instrument.pipSize;
    const tpDist = (parseFloat(takeProfitPips) || 55) * instrument.pipSize;

    if ((activeMode === 'DEMO' || activeMode === 'LIVE') && !currentConfig.loginId?.trim()) {
      onNotify(`Enter your MT5 ${activeMode} Server & Login ID first to deploy ${activeMode} orders.`);
      return;
    }

    const available = balances[activeMode] ?? 0;
    if (parsedMargin > available) {
      onNotify(`Insufficient MT5 ${activeMode} margin ($${available.toFixed(2)} available).`);
      return;
    }

    const decimals = instrument.pipSize < 0.01 ? 5 : 2;
    const slPrice =
      direction === 'BUY'
        ? roundAmount(currentPrice - slDist, decimals)
        : roundAmount(currentPrice + slDist, decimals);
    const tpPrice =
      direction === 'BUY'
        ? roundAmount(currentPrice + tpDist, decimals)
        : roundAmount(currentPrice - tpDist, decimals);

    onOpenTrade({
      platform: 'MT5',
      mode: activeMode,
      pair: instrument.symbol,
      direction,
      amount: parsedMargin,
      lotSize: parsedLots,
      leverage: parseInt(leverage, 10) || 100,
      entryPrice: currentPrice,
      currentPrice,
      stopLoss: slPrice,
      takeProfit: tpPrice,
      strategyTag: currentConfig.autoSignalEnabled ? 'MT5_AUTO_EA' : 'MT5_MANUAL',
    });

    if (onSendTelegramSignal) {
      onSendTelegramSignal(
        `MT5 ${direction} ${instrument.symbol}`,
        [
          `📊 <b>MT5 ${activeMode} SIGNAL EXECUTED</b>`,
          `• <b>Pair:</b> ${instrument.symbol}`,
          `• <b>Action:</b> ${direction} (${parsedLots} lots @ 1:${leverage})`,
          `• <b>Entry:</b> ${currentPrice}`,
          `• <b>SL / TP:</b> ${slPrice} / ${tpPrice}`,
        ].join('\n')
      );
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header + Sub-Mode Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-sky-400">
            METATRADER 5 EXPERT ADVISOR ENGINE
          </span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            <LineChart className="w-6 h-6 text-sky-400" />
            <span>MT5 Bot ({subMode})</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {language === 'ta'
              ? 'Forex, Gold (XAU/USD) & Index CFD-களுக்கான Paper, Demo, Live & History மையம்.'
              : 'Forex, Gold (XAU/USD) & Index CFD execution with Lot Sizing, Auto SL/TP & Broker Bridge.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
          {(['PAPER', 'DEMO', 'LIVE', 'HISTORY'] as BotSubMode[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onSelectSubMode(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                subMode === tab
                  ? 'bg-slate-800 text-white border border-sky-500/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {tab === 'HISTORY' && <History className="w-3.5 h-3.5" />}
              <span>{tab}</span>
            </button>
          ))}
        </div>
      </div>

      {subMode !== 'HISTORY' ? (
        <>
          {/* Balance & Broker Connection Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-400">MT5 {activeMode} Equity</span>
                {activeMode === 'PAPER' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBal(true);
                      setBalInput(String(balances.PAPER));
                    }}
                    className="text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {editingBal ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={balInput}
                    onChange={(e) => setBalInput(e.target.value)}
                    className="w-full bg-slate-950 border border-sky-500 rounded px-2 py-1 text-sm font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = parseFloat(balInput);
                      if (Number.isFinite(v) && v >= 0) onUpdateBalance('PAPER', v);
                      setEditingBal(false);
                    }}
                    className="p-1.5 bg-emerald-500 text-slate-950 rounded cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBal(false)}
                    className="p-1.5 bg-slate-800 text-slate-300 rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="text-2xl font-extrabold font-mono text-sky-400 tabular-nums">
                  ${(balances[activeMode] ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                Open Positions: {openTrades.length} · Margin Used: ${openTrades.reduce((a, t) => a + t.amount, 0).toFixed(2)}
              </span>
            </div>

            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-slate-300 flex items-center gap-1.5">
                  <Server className="w-4 h-4 text-sky-400" />
                  MT5 {activeMode} Terminal Bridge Configuration
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig(activeMode, { autoSignalEnabled: !currentConfig.autoSignalEnabled })
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    currentConfig.autoSignalEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {currentConfig.autoSignalEnabled ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>Auto-EA: {currentConfig.autoSignalEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={currentConfig.serverName || ''}
                  onChange={(e) => onUpdateConfig(activeMode, { serverName: e.target.value })}
                  placeholder="Broker Server (e.g. Exness-MT5Real)"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  value={currentConfig.loginId || ''}
                  onChange={(e) => onUpdateConfig(activeMode, { loginId: e.target.value })}
                  placeholder={`MT5 ${activeMode} Login ID`}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  value={currentConfig.webhookUrl || ''}
                  onChange={(e) => onUpdateConfig(activeMode, { webhookUrl: e.target.value })}
                  placeholder="Optional EA Bridge Webhook URL"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Order Ticket + Live Watchlist */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Order Ticket */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">MT5 Bot Order Execution</h2>
                <span className="text-xs font-mono text-sky-400 tabular-nums">
                  {instrument.symbol}: {currentPrice}
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">Instrument</label>
                  <select
                    value={selectedSymbol}
                    onChange={(e) => setSelectedSymbol(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-sky-500"
                  >
                    {MT5_INSTRUMENTS.map((q) => (
                      <option key={q.symbol} value={q.symbol}>
                        {q.symbol} — {q.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">Lot Size</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={lotSize}
                      onChange={(e) => setLotSize(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">Margin (USD)</label>
                    <input
                      type="number"
                      min="10"
                      value={marginUsd}
                      onChange={(e) => setMarginUsd(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">SL (Pips)</label>
                    <input
                      type="number"
                      value={stopLossPips}
                      onChange={(e) => setStopLossPips(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-red-300 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">TP (Pips)</label>
                    <input
                      type="number"
                      value={takeProfitPips}
                      onChange={(e) => setTakeProfitPips(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-emerald-300 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">Leverage</label>
                    <select
                      value={leverage}
                      onChange={(e) => setLeverage(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-xs font-mono text-white tabular-nums"
                    >
                      <option value="50">1:50</option>
                      <option value="100">1:100</option>
                      <option value="200">1:200</option>
                      <option value="500">1:500</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handlePlaceMt5Order('BUY')}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <TrendingUp className="w-4 h-4" />
                    <span>BUY / LONG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlaceMt5Order('SELL')}
                    className="py-2.5 px-3 bg-red-600 hover:bg-red-500 text-white font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <TrendingDown className="w-4 h-4" />
                    <span>SELL / SHORT</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Active Open MT5 Positions */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-white">
                  Active MT5 {activeMode} Positions ({openTrades.length})
                </h2>
                <span className="text-xs font-mono text-slate-400">Auto-closes at SL / TP</span>
              </div>

              {openTrades.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs font-mono text-slate-500">
                  <p>No active MT5 {activeMode} positions open.</p>
                  <p className="mt-1">Select a Forex/Gold pair and click BUY or SELL to execute.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3">Symbol</th>
                        <th className="py-2 px-3">Side / Lots</th>
                        <th className="py-2 px-3 text-right">Entry</th>
                        <th className="py-2 px-3 text-right">Live</th>
                        <th className="py-2 px-3 text-right">SL / TP</th>
                        <th className="py-2 px-3 text-right">Floating PnL</th>
                        <th className="py-2 pl-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 tabular-nums">
                      {openTrades.map((tr) => {
                        const livePx = livePrices[tr.pair] || tr.entryPrice;
                        const floating = calculateMt5FloatingPnl(
                          tr.pair,
                          tr.direction === 'SELL' ? 'SELL' : 'BUY',
                          tr.entryPrice,
                          livePx,
                          tr.lotSize || 0.1
                        );
                        return (
                          <tr key={tr.id} className="hover:bg-slate-800/30">
                            <td className="py-2.5 pr-3 font-bold text-white">{tr.pair}</td>
                            <td className="py-2.5 px-3">
                              <span className={tr.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'}>
                                {tr.direction}
                              </span>{' '}
                              <span className="text-slate-400">{tr.lotSize}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-300">{tr.entryPrice}</td>
                            <td className="py-2.5 px-3 text-right text-white">{livePx}</td>
                            <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
                              {tr.stopLoss} / {tr.takeProfit}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-bold ${
                                floating >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {floating >= 0 ? '+' : '-'}${Math.abs(floating).toFixed(2)}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => onCloseTrade(tr.id, livePx)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded text-[11px] cursor-pointer"
                              >
                                Close
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        /* MT5 History Sub-View */
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-white">MT5 Closed Trade History ({settledTrades.length})</h2>
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHistoryModeFilter(m)}
                  className={`px-2.5 py-1 rounded text-xs font-mono cursor-pointer border ${
                    historyModeFilter === m
                      ? 'bg-slate-800 text-white border-slate-700 font-bold'
                      : 'bg-slate-950 text-slate-400 border-slate-800'
                  }`}
                >
                  {m}
                </button>
              ))}
              {settledTrades.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="px-2.5 py-1 bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 rounded text-xs font-mono cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear MT5 History
                </button>
              )}
            </div>
          </div>

          {settledTrades.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-slate-500">
              No closed MT5 trades recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 px-3">Mode</th>
                    <th className="py-2 px-3">Pair</th>
                    <th className="py-2 px-3">Side / Lots</th>
                    <th className="py-2 px-3 text-right">Entry → Exit</th>
                    <th className="py-2 pl-3 text-right">PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {settledTrades.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3 text-slate-400">
                        {new Date(tr.closedAt || tr.openedAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-3 text-sky-300">{tr.mode}</td>
                      <td className="py-2.5 px-3 font-bold text-white">{tr.pair}</td>
                      <td className="py-2.5 px-3">
                        <span className={tr.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'}>
                          {tr.direction}
                        </span>{' '}
                        {tr.lotSize}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {tr.entryPrice} → {tr.exitPrice}
                      </td>
                      <td
                        className={`py-2.5 pl-3 text-right font-bold ${
                          tr.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {tr.pnl >= 0 ? '+' : '-'}${Math.abs(tr.pnl).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
