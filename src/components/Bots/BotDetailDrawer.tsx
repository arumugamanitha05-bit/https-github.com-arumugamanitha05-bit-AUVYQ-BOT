import React from 'react';
import { X, Play, Pause, Trash2, Layers, FileText, TrendingUp, TrendingDown, AlertTriangle, Clock } from 'lucide-react';
import { BotModel, BotConfig, CryptoTicker } from '../../types/trading';
import { classifyTradeOutcome, calculateWinRate } from '../../services/botExecutionEngine';
import { fetchLiveOrderBook } from '../../services/realMarketFeedService';
import { BotLiquidityImpact, evaluateBotLiquidityImpact, TOP_OF_BOOK_THRESHOLD_PCT } from '../../services/liquidityDepthService';
import { formatColomboDateTime, getActiveTimeZoneLabel, getBotLastActivityIso, getBotStartedAtIso } from '../../services/dateTimeService';

interface BotDetailDrawerProps {
  bot: BotModel | null;
  onClose: () => void;
  tickers: CryptoTicker[];
  onToggleBotStatus: (botId: string) => void;
  onDeleteBot: (botId: string) => void;
  onCancelOrder?: (botId: string, orderId: string) => void;
  onUpdateBotConfig?: (botId: string, configPatch: Partial<BotConfig>) => void;
}

export const BotDetailDrawer: React.FC<BotDetailDrawerProps> = ({
  bot,
  onClose,
  tickers,
  onToggleBotStatus,
  onDeleteBot,
  onCancelOrder,
  onUpdateBotConfig,
}) => {
  const [tp1Edit, setTp1Edit] = React.useState<string>('2');
  const [tp2Edit, setTp2Edit] = React.useState<string>('4');
  const [tp3Edit, setTp3Edit] = React.useState<string>('6');
  const [slEdit, setSlEdit] = React.useState<string>('3');
  const [spotTpEdit, setSpotTpEdit] = React.useState<string>('3.5');
  const [spotSlEdit, setSpotSlEdit] = React.useState<string>('0');
  const [liquidityImpact, setLiquidityImpact] = React.useState<BotLiquidityImpact | null>(null);

  React.useEffect(() => {
    if (!bot) return;
    const cfg = bot.config || {};
    const tp3 = cfg.tp3Percent ?? cfg.takeProfitPercent ?? 6;
    setTp1Edit(String(cfg.tp1Percent ?? Number((tp3 * 0.34).toFixed(1))));
    setTp2Edit(String(cfg.tp2Percent ?? Number((tp3 * 0.67).toFixed(1))));
    setTp3Edit(String(tp3));
    setSlEdit(String(cfg.stopLossPercent ?? 3));
    setSpotTpEdit(String(cfg.takeProfitPercent ?? 3.5));
    setSpotSlEdit(String(cfg.stopLossPercent ?? 0));
  }, [bot?.id, bot?.config?.tp1Percent, bot?.config?.tp2Percent, bot?.config?.tp3Percent, bot?.config?.takeProfitPercent, bot?.config?.stopLossPercent]);

  React.useEffect(() => {
    if (!bot) {
      setLiquidityImpact(null);
      return;
    }
    let cancelled = false;
    const marketType = bot.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
    const livePx = (Array.isArray(tickers) ? tickers : []).find((t) => t.symbol === bot.pair)?.price;
    void fetchLiveOrderBook(bot.pair, 20, marketType).then((book) => {
      if (cancelled) return;
      setLiquidityImpact(
        evaluateBotLiquidityImpact({
          bot,
          orderBook: book,
          livePrice: livePx,
          thresholdPct: TOP_OF_BOOK_THRESHOLD_PCT,
        })
      );
    });
    return () => {
      cancelled = true;
    };
  }, [bot?.id, bot?.pair, bot?.strategy, bot?.config?.investmentAmount, bot?.config?.leverage, tickers]);

  if (!bot) return null;

  const botConfig = bot.config || { investmentAmount: 0 };
  const safeTickers = Array.isArray(tickers) ? tickers : [];
  const ticker = safeTickers.find((t) => t.symbol === bot.pair) || safeTickers[0] || {
    symbol: bot.pair || 'BTC/USDT',
    baseAsset: (bot.pair || 'BTC/USDT').split('/')[0] || 'BTC',
    price: 0,
  };

  const safeActiveOrders = Array.isArray(bot.activeGridOrders) ? bot.activeGridOrders.filter(Boolean) : [];
  const basePx = Number.isFinite(Number(ticker?.price)) ? Number(ticker.price) : 0;
  const gridOrders = safeActiveOrders.length > 0
    ? safeActiveOrders
    : [
        { id: '1', side: 'SELL' as const, type: 'LIMIT' as const, price: basePx * 1.018, amount: 0.05, total: basePx * 1.018 * 0.05, status: 'OPEN' as const, createdAt: 'Just now' },
        { id: '2', side: 'SELL' as const, type: 'LIMIT' as const, price: basePx * 1.009, amount: 0.05, total: basePx * 1.009 * 0.05, status: 'OPEN' as const, createdAt: 'Just now' },
        { id: '3', side: 'BUY' as const, type: 'LIMIT' as const, price: basePx * 0.991, amount: 0.05, total: basePx * 0.991 * 0.05, status: 'OPEN' as const, createdAt: 'Just now' },
        { id: '4', side: 'BUY' as const, type: 'LIMIT' as const, price: basePx * 0.982, amount: 0.05, total: basePx * 0.982 * 0.05, status: 'OPEN' as const, createdAt: 'Just now' },
      ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border-l border-slate-800 w-full max-w-xl h-full shadow-2xl flex flex-col justify-between overflow-y-auto">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/80 sticky top-0 z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`w-2 h-2 rounded-full ${
                  bot.status === 'RUNNING' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="text-xs font-mono font-bold text-slate-400">{bot.mode} MODE</span>
              <span className="text-slate-600">·</span>
              <span className="text-xs font-mono text-cyan-400">{bot.strategy}</span>
            </div>
            <h2 className="text-lg font-bold text-white">{bot.name}</h2>
            <div className="text-xs text-slate-400 font-mono">Pair: {bot.pair}</div>
          </div>

          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 flex-1">
          
          {/* Quick Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 block">NET PnL (FEE)</span>
              <span className={`text-base font-extrabold font-mono tabular-nums ${(bot.totalPnL ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {(bot.totalPnL ?? 0) >= 0 ? '+' : ''}${(bot.totalPnL ?? 0).toFixed(2)}
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 block">AVG COST BASIS</span>
              <span className="text-base font-extrabold text-cyan-300 font-mono tabular-nums">
                {bot.averageCostBasis ? `$${bot.averageCostBasis.toLocaleString()}` : `$${ticker.price.toLocaleString()}`}
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 block">WIN RATE</span>
              <span className="text-base font-extrabold text-cyan-400 font-mono tabular-nums">
                {(() => {
                  const rate = calculateWinRate(bot.winCount, bot.lossCount);
                  return rate !== null ? `${rate.toFixed(1)}%` : '0.0%';
                })()}
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 block">W / L TRADES</span>
              <div className="text-base font-extrabold font-mono tabular-nums flex items-center gap-1">
                <span className="text-emerald-400">{bot.winCount}W</span>
                <span className="text-slate-600">/</span>
                <span className="text-red-400">{bot.lossCount}L</span>
              </div>
            </div>
          </div>

          {/* Bot Lifecycle & Timestamps (Sri Lanka Time · Asia/Colombo, UTC+5:30) */}
          {(() => {
            const startedAtIso = getBotStartedAtIso(bot);
            const lastActivityIso = getBotLastActivityIso(bot);
            const activeEntryAt =
              bot.strategy === 'FUTURES_GRID'
                ? bot.futuresPosition?.openedAt
                : bot.openPosition?.openedAt;
            return (
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                  <span className="text-white font-bold flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-cyan-400" />
                    <span>Bot Lifecycle &amp; Timestamps</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-[10px] text-cyan-300 font-semibold">
                    {getActiveTimeZoneLabel()}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-500 block">BOT CREATED DATE &amp; TIME</span>
                    <span className="text-slate-100 font-semibold tabular-nums">
                      {formatColomboDateTime(bot.createdTime)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">BOT STARTED DATE &amp; TIME</span>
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
                  {activeEntryAt && (
                    <div>
                      <span className="text-[10px] text-slate-500 block">ACTIVE POSITION ENTRY</span>
                      <span className="text-emerald-200 font-semibold tabular-nums">
                        {formatColomboDateTime(activeEntryAt)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Live Top-of-Book Liquidity Depth Alert */}
          {liquidityImpact && liquidityImpact.severity !== 'UNAVAILABLE' && (
            <div
              role={liquidityImpact.exceedsThreshold ? 'alert' : undefined}
              className={`p-3.5 rounded-lg border text-xs font-mono tabular-nums flex flex-wrap items-center justify-between gap-2 ${
                liquidityImpact.exceedsThreshold
                  ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {liquidityImpact.exceedsThreshold && (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span>
                  {liquidityImpact.exceedsThreshold
                    ? `Top-of-Book Alert: Position $${liquidityImpact.positionNotionalUsdt.toFixed(0)} is ${liquidityImpact.topOfBookRatioPct.toFixed(1)}% of L1 ${liquidityImpact.relevantBookSide} ($${liquidityImpact.relevantTopDepthUsdt.toFixed(0)})`
                    : `L1 Depth OK: ${liquidityImpact.topOfBookRatioPct.toFixed(1)}% of Top-of-Book ${liquidityImpact.relevantBookSide} ($${liquidityImpact.relevantTopDepthUsdt.toFixed(0)})`}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Est. Slippage: {liquidityImpact.estimatedSlippagePct.toFixed(3)}% ({liquidityImpact.levelsSwept} lvl)
              </span>
            </div>
          )}

          {/* Config Specs */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between text-slate-400 font-bold border-b border-slate-800/80 pb-2">
              <span className="text-white">Bot Configuration Parameters</span>
              <span className="text-emerald-400">${botConfig.investmentAmount ?? 0} USDT Capital</span>
            </div>

            {bot.strategy === 'GRID' && (
              <div className="grid grid-cols-2 gap-3 text-slate-300">
                <div>Lower Price: <span className="text-white font-bold">${botConfig.lowerPrice?.toLocaleString()}</span></div>
                <div>Upper Price: <span className="text-white font-bold">${botConfig.upperPrice?.toLocaleString()}</span></div>
                <div>Grid Count: <span className="text-cyan-400 font-bold">{botConfig.gridCount} levels</span></div>
                <div>Spacing: <span className="text-slate-400">Arithmetic</span></div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-slate-300 pt-2 border-t border-slate-800/60">
              <div>
                Take Profit:{' '}
                <span className="text-emerald-400 font-bold">
                  {bot.strategy === 'FUTURES_GRID' && (botConfig.multiTpEnabled || botConfig.tp1Percent)
                    ? `TP1 +${botConfig.tp1Percent ?? 2}% · TP2 +${botConfig.tp2Percent ?? 4}% · TP3 +${botConfig.tp3Percent ?? botConfig.takeProfitPercent ?? 6}%`
                    : `+${botConfig.takeProfitPercent || 3.5}%`}
                </span>
              </div>
              <div>
                Stop Loss:{' '}
                {(botConfig.stopLossPercent ?? 0) <= 0 ? (
                  <span className="text-emerald-400 font-bold">0% (Spot Hold)</span>
                ) : (
                  <span className="text-red-400 font-bold">-{botConfig.stopLossPercent}%</span>
                )}
              </div>
            </div>

            {bot.strategy === 'FUTURES_GRID' && onUpdateBotConfig && (
              <div className="pt-3 border-t border-slate-800/60 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-300 font-bold">🎯 Futures TP 1, 2, 3 &amp; Stop-Loss Controls</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBotConfig(bot.id, {
                        multiTpEnabled: !(botConfig.multiTpEnabled || Boolean(botConfig.tp1Percent)),
                        tp1Percent: parseFloat(tp1Edit) || 2.0,
                        tp2Percent: parseFloat(tp2Edit) || 4.0,
                        tp3Percent: parseFloat(tp3Edit) || 6.0,
                        takeProfitPercent: parseFloat(tp3Edit) || 6.0,
                        moveSlOnTp1: botConfig.moveSlOnTp1 ?? true,
                      })
                    }
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                      botConfig.multiTpEnabled || botConfig.tp1Percent
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {botConfig.multiTpEnabled || botConfig.tp1Percent ? 'TP 1·2·3 ON' : 'Enable TP 1·2·3'}
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[9px] text-emerald-400 mb-0.5">TP1 ROI %</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.8"
                      value={tp1Edit}
                      onChange={(e) => setTp1Edit(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-emerald-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-emerald-400 mb-0.5">TP2 ROI %</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1.2"
                      value={tp2Edit}
                      onChange={(e) => setTp2Edit(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-emerald-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-cyan-300 mb-0.5">TP3 ROI %</label>
                    <input
                      type="number"
                      step="0.5"
                      min="2.0"
                      value={tp3Edit}
                      onChange={(e) => setTp3Edit(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-cyan-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-rose-400 mb-0.5">SL ROI %</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1.5"
                      value={slEdit}
                      onChange={(e) => setSlEdit(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-rose-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBotConfig(bot.id, {
                        moveSlOnTp1: !(botConfig.moveSlOnTp1 ?? true),
                      })
                    }
                    className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                      (botConfig.moveSlOnTp1 ?? true)
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {(botConfig.moveSlOnTp1 ?? true) ? '🛡️ Auto SL → BE on TP1: ON' : 'Auto SL → BE: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sl = Math.max(1.5, parseFloat(slEdit) || 3.0);
                      const tp3 = Math.max(2.0, parseFloat(tp3Edit) || 6.0);
                      const tp1 = Math.max(0.8, Math.min(tp3 - 0.8, parseFloat(tp1Edit) || 2.0));
                      const tp2 = Math.max(tp1 + 0.4, Math.min(tp3 - 0.4, parseFloat(tp2Edit) || 4.0));
                      onUpdateBotConfig(bot.id, {
                        multiTpEnabled: true,
                        tp1Percent: tp1,
                        tp2Percent: tp2,
                        tp3Percent: tp3,
                        takeProfitPercent: tp3,
                        stopLossPercent: sl,
                      });
                    }}
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded text-[10px] cursor-pointer"
                  >
                    Save TP 1·2·3 &amp; SL
                  </button>
                </div>
              </div>
            )}

            {/* Trailing Stop-Loss & Trailing Up-Grid Telemetry + Live Toggles */}
            <div className="pt-3 border-t border-slate-800/60 space-y-2.5">
              {onUpdateBotConfig && bot.strategy !== 'FUTURES_GRID' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-slate-400">Spot Hold Protection: </span>
                      <span className={(botConfig.stopLossPercent ?? 0) <= 0 ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                        {(botConfig.stopLossPercent ?? 0) <= 0 ? 'ON (No Loss Sell)' : `OFF (-${botConfig.stopLossPercent}% SL)`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBotConfig(bot.id, {
                          stopLossPercent: (botConfig.stopLossPercent ?? 0) <= 0 ? 2.0 : 0,
                        })
                      }
                      className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                        (botConfig.stopLossPercent ?? 0) <= 0
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {(botConfig.stopLossPercent ?? 0) <= 0 ? 'Enable 2% SL' : 'Switch to Spot Hold (0% SL)'}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 items-end">
                    <div>
                      <label className="block text-[9px] text-emerald-400 mb-0.5">Spot TP %</label>
                      <input
                        type="number"
                        step="0.2"
                        min="0.4"
                        max="100"
                        value={spotTpEdit}
                        onChange={(e) => setSpotTpEdit(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-emerald-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-rose-400 mb-0.5">Spot SL % (0 = Hold)</label>
                      <input
                        type="number"
                        step="0.2"
                        min="0"
                        max="50"
                        value={spotSlEdit}
                        onChange={(e) => setSpotSlEdit(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-rose-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const tp = Math.max(0.4, Math.min(100, parseFloat(spotTpEdit) || 3.5));
                        const parsedSl = parseFloat(spotSlEdit);
                        const sl = Number.isFinite(parsedSl) && parsedSl >= 0 ? Math.min(50, parsedSl) : 0;
                        onUpdateBotConfig(bot.id, {
                          takeProfitPercent: Number(tp.toFixed(2)),
                          stopLossPercent: Number(sl.toFixed(2)),
                        });
                      }}
                      className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded text-[10px] cursor-pointer"
                    >
                      Save TP &amp; SL
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-slate-400">Trailing SL ({botConfig.trailingStopPercent ?? 1.2}%): </span>
                  <span className={botConfig.trailingStopEnabled ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                    {botConfig.trailingStopEnabled ? 'ACTIVE 🔒' : 'OFF'}
                  </span>
                </div>
                {onUpdateBotConfig && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBotConfig(bot.id, {
                        trailingStopEnabled: !botConfig.trailingStopEnabled,
                        trailingStopPercent: botConfig.trailingStopPercent ?? 1.2,
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      botConfig.trailingStopEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    {botConfig.trailingStopEnabled ? 'Disable Trailing SL' : 'Enable Trailing SL'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                <div>
                  <span className="text-slate-400">Auto-Pause After Profit/Loss: </span>
                  <span className={botConfig.autoPauseOnTradeClose ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
                    {botConfig.autoPauseOnTradeClose ? 'ON ⏸️' : 'OFF'}
                  </span>
                </div>
                {onUpdateBotConfig && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBotConfig(bot.id, {
                        autoPauseOnTradeClose: !botConfig.autoPauseOnTradeClose,
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      botConfig.autoPauseOnTradeClose
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    {botConfig.autoPauseOnTradeClose ? 'Disable Auto-Pause' : 'Enable Auto-Pause'}
                  </button>
                )}
              </div>

              {bot.strategy === 'GRID' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-400">Trailing Up-Grid: </span>
                    <span className={botConfig.trailingUpGridEnabled ? 'text-cyan-400 font-bold' : 'text-slate-500'}>
                      {botConfig.trailingUpGridEnabled ? 'AUTO-SHIFT ON 📈' : 'OFF'}
                    </span>
                  </div>
                  {onUpdateBotConfig && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBotConfig(bot.id, {
                          trailingUpGridEnabled: !botConfig.trailingUpGridEnabled,
                        })
                      }
                      className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                        botConfig.trailingUpGridEnabled
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      {botConfig.trailingUpGridEnabled ? 'Disable Up-Grid' : 'Enable Up-Grid'}
                    </button>
                  )}
                </div>
              )}

              {botConfig.trailingStopEnabled && (
                <div className="grid grid-cols-2 gap-3 text-[11px] bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
                  <div>
                    <span className="text-slate-500 block">High Watermark</span>
                    <span className="text-white font-bold tabular-nums">
                      {bot.highWatermarkPrice ? `$${bot.highWatermarkPrice.toLocaleString()}` : `$${ticker.price.toLocaleString()}`}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Breakeven / Trail Floor</span>
                    <span className={`font-bold tabular-nums ${bot.activeTrailingStopPrice ? 'text-emerald-400' : 'text-amber-300'}`}>
                      {bot.activeTrailingStopPrice ? `$${bot.activeTrailingStopPrice.toLocaleString()} 🛡️` : 'Arms on early profit...'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Active Grid Orders Stream */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-cyan-400" />
              <span>Active Grid Limit Orders ({bot.activeOrdersCount})</span>
            </h3>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2 font-mono text-xs max-h-56 overflow-y-auto">
              {gridOrders.map((ord, i) => {
                const outcome = classifyTradeOutcome({
                  outcome: ord.outcome,
                  pnl: ord.pnl,
                  type: ord.type,
                  status: ord.status,
                  side: ord.side,
                  reason: ord.reason,
                });
                const isWin = outcome === 'WIN';
                const isLoss = outcome === 'LOSS';

                return (
                  <div
                    key={`${ord.id}_${i}`}
                    className={`flex items-center justify-between p-2 rounded border gap-2 ${
                      isWin
                        ? 'bg-emerald-950/25 border-emerald-500/40'
                        : isLoss
                        ? 'bg-red-950/30 border-red-500/45'
                        : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${ord.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {ord.side} {ord.type}
                        </span>
                        <span className="text-white tabular-nums">${(Number.isFinite(Number(ord.price)) ? Number(ord.price) : 0).toFixed(2)}</span>
                      </div>
                      {ord.createdAt && (
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          {formatColomboDateTime(ord.createdAt)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 tabular-nums">{ord.amount} {ticker.baseAsset}</span>
                      
                      {ord.status === 'OPEN' && (
                        <span className="text-[10px] px-2 py-0.5 bg-cyan-950 border border-cyan-800 text-cyan-300 rounded font-bold">
                          OPEN
                        </span>
                      )}

                      {ord.status === 'FILLED' && isWin && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 rounded font-bold tabular-nums">
                          <TrendingUp className="w-3 h-3 text-emerald-400" />
                          WIN {typeof ord.pnl === 'number' ? `+$${ord.pnl.toFixed(2)}` : ''}
                        </span>
                      )}

                      {ord.status === 'FILLED' && isLoss && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 bg-red-500/20 border border-red-500/50 text-red-300 rounded font-bold tabular-nums">
                          <TrendingDown className="w-3 h-3 text-red-400" />
                          LOST {typeof ord.pnl === 'number' ? `-$${Math.abs(ord.pnl).toFixed(2)}` : ''}
                        </span>
                      )}

                      {ord.status === 'FILLED' && !isWin && !isLoss && (
                        <span className="text-[10px] px-2 py-0.5 bg-slate-800 border border-slate-700 text-slate-300 rounded font-bold">
                          FILLED
                        </span>
                      )}

                      {ord.status === 'CANCELED' && (
                        <span className="text-[10px] px-2 py-0.5 bg-slate-800 text-slate-400 rounded font-bold">
                          CANCELED ⚪
                        </span>
                      )}

                      {ord.status === 'OPEN' && onCancelOrder && (
                        <button
                          onClick={() => onCancelOrder(bot.id, ord.id)}
                          className="text-[10px] px-1.5 py-0.5 bg-red-950/80 hover:bg-red-900 text-red-300 border border-red-800/80 rounded transition-colors"
                          title="Cancel this order"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Execution Logs Stream */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Live Execution Logs Stream</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono normal-case">SL · UTC+5:30</span>
            </h3>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2 max-h-48 overflow-y-auto font-mono text-xs">
              {(Array.isArray(bot.logs) ? bot.logs.filter(Boolean) : []).map((log, idx) => (
                <div key={`${log.id}_${idx}`} className="flex items-start gap-2 py-1 border-b border-slate-900/60 last:border-0">
                  <span className="text-[10px] text-slate-500 whitespace-nowrap tabular-nums">
                    {formatColomboDateTime(log.timestamp)}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 rounded ${
                      log.level === 'SUCCESS' ? 'bg-emerald-950 text-emerald-400' :
                      log.level === 'WARN' ? 'bg-amber-950 text-amber-400' :
                      log.level === 'ERROR' ? 'bg-red-950 text-red-400' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {log.level}
                  </span>
                  <span className="text-slate-300 text-[11px] leading-snug">{log.message}</span>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-slate-800 bg-slate-900/80 sticky bottom-0 flex items-center justify-between gap-3">
          <button
            onClick={() => onToggleBotStatus(bot.id)}
            className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
              bot.status === 'RUNNING'
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 hover:bg-amber-500/30'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 font-bold'
            }`}
          >
            {bot.status === 'RUNNING' ? (
              <>
                <Pause className="w-4 h-4" /> Pause Execution
              </>
            ) : (
              <>
                <Play className="w-4 h-4" /> Resume Bot
              </>
            )}
          </button>

          <button
            onClick={() => {
              onDeleteBot(bot.id);
              onClose();
            }}
            className="px-4 py-2.5 bg-red-950/60 hover:bg-red-900 text-red-400 border border-red-800/80 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Bot</span>
          </button>
        </div>

      </div>
    </div>
  );
};
