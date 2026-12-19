import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Cpu,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { AiBotDraft, BotModel, CryptoTicker, Mode } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  FUTURES_ALGO_CATEGORIES,
  FUTURES_PROFIT_ALGORITHMS,
  FuturesAlgoCategory,
  FuturesProfitAlgorithm,
  buildFuturesBotDraftFromAlgorithm,
  recommendFuturesAlgorithmsForCondition,
} from '../../services/futuresProfitAlgorithms';
import { CoinSearchSelect } from '../Common/CoinSearchSelect';

interface AiAssistantLaunchViewProps {
  bots: BotModel[];
  tickers?: CryptoTicker[];
  mode: Mode;
  activeBalance: number;
  futuresBalance?: number;
  language?: Language;
  onOpenCopilotModal: () => void;
  onOpenCopilotWithPrompt?: (promptText: string, focusPair?: string) => void;
  onDeployStrategy?: (draft: AiBotDraft) => void;
}

export const AiAssistantLaunchView: React.FC<AiAssistantLaunchViewProps> = ({
  bots,
  tickers = [],
  mode,
  activeBalance,
  futuresBalance,
  language = 'en',
  onOpenCopilotModal,
  onOpenCopilotWithPrompt,
  onDeployStrategy,
}) => {
  const isTa = language === 'ta';
  const [selectedPair, setSelectedPair] = useState<string>(tickers[0]?.symbol || 'BTC/USDT');
  const [capitalInput, setCapitalInput] = useState<string>('300');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<FuturesAlgoCategory | 'ALL'>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'AUTO' | 'LONG' | 'SHORT'>('ALL');

  const runningCount = bots.filter((b) => b.status === 'RUNNING').length;
  const zeroTradeCount = bots.filter((b) => Number(b.tradesExecuted || 0) === 0).length;

  const selectedTicker = useMemo(
    () => tickers.find((t) => t.symbol === selectedPair) || tickers[0],
    [tickers, selectedPair]
  );
  const livePrice = selectedTicker?.price || 70000;
  const liveChange24h = selectedTicker?.change24h || 0;

  const matchingAlgorithms = useMemo(
    () =>
      recommendFuturesAlgorithmsForCondition({
        query: searchQuery,
        change24h: liveChange24h,
        sideFilter,
        categoryFilter,
        limit: 100,
      }),
    [searchQuery, liveChange24h, sideFilter, categoryFilter]
  );

  const handleDeployAlgo = (algo: FuturesProfitAlgorithm) => {
    if (!onDeployStrategy) return;
    const cap = Number(capitalInput);
    const draft = buildFuturesBotDraftFromAlgorithm({
      algorithm: algo,
      symbol: selectedPair,
      currentPrice: livePrice,
      capitalUsdt: Number.isFinite(cap) && cap >= 50 ? cap : 300,
    });
    onDeployStrategy(draft);
  };

  const handleAskAiAboutAlgo = (algo: FuturesProfitAlgorithm) => {
    const promptText = isTa
      ? `${selectedPair} (${livePrice}) நாணயத்திற்கு [${algo.id}] ${algo.name} (${algo.recommendedLeverage}× Isolated · TP +${algo.tp3Percent}% / SL -${algo.stopLossPercent}%) Futures Profit Algorithm பொருந்துமா? முழு Risk & Entry விவரம் கொடு.`
      : `Analyze [${algo.id}] ${algo.name} for ${selectedPair} at $${livePrice} (${liveChange24h >= 0 ? '+' : ''}${liveChange24h}% 24h) and prepare an optimized ${algo.recommendedLeverage}× Isolated Futures Bot setup.`;
    if (onOpenCopilotWithPrompt) {
      onOpenCopilotWithPrompt(promptText, selectedPair);
    } else {
      onOpenCopilotModal();
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-cyan-400">
            100 FUTURES PROFIT ALGORITHMS · AI SUPPORT BOT
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-cyan-400 shrink-0" />
            <span>
              {isTa
                ? 'AUVYQ AI Support Bot & 100 Futures அல்காரிதம்கள்'
                : 'AUVYQ AI Support Bot & 100 Futures Algorithms'}
            </span>
          </h1>
          <p className="text-xs text-slate-400 font-mono">
            {isTa
              ? '100 Futures லாப அல்காரிதம்களை AI Support Bot மூலம் ஆய்வு செய்து, ஒரே கிளிக்கில் Futures Bot-ஆக உருவாக்குங்கள்.'
              : 'Audit running bots, consult the AI Support Bot, and deploy any of 100 Futures Profit Algorithms with 3× Isolated protection.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCopilotModal}
          className="px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isTa ? 'AI Support Chat திற' : 'Open AI Support Chat'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <Bot className="w-4 h-4 text-emerald-400" />
            <span>{isTa ? `செயலில் உள்ள பாட்கள் (${mode})` : `Active Fleet (${mode})`}</span>
          </div>
          <div className="text-xl font-extrabold font-mono text-white tabular-nums">
            {runningCount} {isTa ? 'இயங்கும்' : 'Running'} / {zeroTradeCount} {isTa ? '0-டிரேட்' : 'Idle'}
          </div>
          <p className="text-[11px] font-mono text-slate-500">
            {isTa ? 'AI Support மூலம் Idle பாட்களை உடனே சரிபார்க்கலாம்.' : 'Ask AI Support to diagnose 0-trade bots anytime.'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <span>{isTa ? 'Futures உத்தி தொகுப்பு' : 'Futures Profit Library'}</span>
          </div>
          <div className="text-xl font-extrabold font-mono text-cyan-300 tabular-nums">
            {FUTURES_PROFIT_ALGORITHMS.length} {isTa ? 'அல்காரிதம்கள்' : 'Algorithms'}
          </div>
          <p className="text-[11px] font-mono text-slate-500">
            {isTa ? '10 பிரிவுகளில் 100 தானியங்கி Futures உத்திகள்.' : '10 quantitative strategy families · 1-click deployment.'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>{isTa ? 'கிடைக்கும் முதலீடு' : 'Available Mode Capital'}</span>
          </div>
          <div className="text-xl font-extrabold font-mono text-amber-300 tabular-nums">
            ${(typeof futuresBalance === 'number' ? futuresBalance : activeBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] font-mono text-slate-500">
            {typeof futuresBalance === 'number'
              ? isTa
                ? `Futures இருப்பு · Spot: $${activeBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                : `Futures Paper Margin · Spot: $${activeBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
              : 'Isolated margin · Multi-TP 1/2/3 & early breakeven shield.'}
          </p>
        </div>
      </div>

      {/* Interactive 100 Futures Profit Algorithms Builder & Browser */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {isTa
                  ? '100 Futures Profit Algorithms — உருவாக்கு & AI ஆதரவு'
                  : '100 Futures Profit Algorithms — Create & Deploy Suite'}
              </span>
            </h2>
            <p className="text-xs font-mono text-slate-400 mt-0.5 tabular-nums">
              Showing {matchingAlgorithms.length} of {FUTURES_PROFIT_ALGORITHMS.length} algorithms · Target {selectedPair} (${livePrice.toLocaleString()})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tickers.length > 0 && (
              <div className="w-44 sm:w-48">
                <CoinSearchSelect
                  tickers={tickers}
                  value={selectedPair}
                  onChange={setSelectedPair}
                  placeholder={isTa ? 'நாணயம்...' : 'Target coin...'}
                  compact
                  accent="cyan"
                  ariaLabel="Target Futures coin pair"
                />
              </div>
            )}

            <label className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-300">
              <span className="text-slate-500">Margin $</span>
              <input
                type="number"
                min={50}
                step={50}
                value={capitalInput}
                onChange={(e) => setCapitalInput(e.target.value)}
                aria-label="Margin USDT allocation"
                className="w-16 bg-transparent text-white font-bold tabular-nums focus:outline-none"
              />
            </label>

            {/* Side Filter */}
            <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
              {(['ALL', 'AUTO', 'LONG', 'SHORT'] as const).map((sf) => (
                <button
                  key={sf}
                  type="button"
                  onClick={() => setSideFilter(sf)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sideFilter === sf
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sf}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search & Category Tabs */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isTa
                  ? '100 Futures Algorithms தேடுக (எ.கா: FPA-021, squeeze, scalp, funding, ema, 5x)...'
                  : 'Search 100 algorithms by name, ID (FPA-001..FPA-100), indicator, or strategy...'
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                categoryFilter === 'ALL'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              All 100
            </button>
            {FUTURES_ALGO_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  categoryFilter === cat.id
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {isTa ? cat.taLabel : cat.label} (10)
              </button>
            ))}
          </div>
        </div>

        {/* 100 Algorithm Cards Grid */}
        {matchingAlgorithms.length === 0 ? (
          <div className="p-8 text-center bg-slate-950 border border-slate-800 rounded-lg space-y-2">
            <p className="text-xs font-mono text-slate-400">
              {isTa
                ? 'தேடலுக்குப் பொருந்தும் Futures Algorithm கிடைக்கவில்லை.'
                : 'No Futures Profit Algorithms matched your filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('ALL');
                setSideFilter('ALL');
              }}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-mono font-bold rounded-lg cursor-pointer"
            >
              {isTa ? 'அனைத்தையும் காட்டு (100)' : 'Show All 100 Algorithms'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[680px] overflow-y-auto pr-1">
            {matchingAlgorithms.map((algo) => (
              <div
                key={algo.id}
                className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-1.5">
                  {/* Unboxed typographic metadata line */}
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                    <span>
                      <strong className="text-cyan-300">{algo.id}</strong> · {algo.timeframe} ·{' '}
                      {algo.recommendedLeverage}× {algo.marginType}
                    </span>
                    <span
                      className={
                        algo.sideBias === 'LONG'
                          ? 'text-emerald-400 font-bold'
                          : algo.sideBias === 'SHORT'
                          ? 'text-rose-400 font-bold'
                          : 'text-amber-300 font-bold'
                      }
                    >
                      {algo.sideBias}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-white leading-snug">{algo.name}</h3>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isTa ? algo.logicSummary.ta : algo.logicSummary.en}
                  </p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-emerald-400">
                      TP {algo.tp1Percent}/{algo.tp2Percent}/{algo.tp3Percent}%
                    </span>
                    <span className="text-rose-400">SL -{algo.stopLossPercent}%</span>
                    <span className="text-slate-400">Trail {algo.trailingStopPercent}%</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAskAiAboutAlgo(algo)}
                      className="flex-1 py-2 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[11px] font-mono font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{isTa ? 'AI ஆலோசனை' : 'Ask AI'}</span>
                    </button>

                    {onDeployStrategy && (
                      <button
                        type="button"
                        onClick={() => handleDeployAlgo(algo)}
                        className="flex-1 py-2 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-mono font-bold transition-colors flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Bot className="w-3.5 h-3.5 shrink-0" />
                        <span>{isTa ? 'Bot உருவாக்கு' : 'Deploy Bot'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
