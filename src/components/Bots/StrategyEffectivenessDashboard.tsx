import React, { useMemo, useState } from 'react';
import * as d3 from 'd3';
import {
  ArrowDownUp,
  BarChart2,
  Copy,
  Layers,
  Plus,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  AiBotDraft,
  BotModel,
  CryptoTicker,
  IsolatedTestWalletState,
  Mode,
  Order,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  BotConfigurationRank,
  EffectivenessDataSource,
  EffectivenessMarketScope,
  EffectivenessMetric,
  EffectivenessTier,
  StrategyEffectivenessCell,
  buildStrategyEffectivenessReport,
} from '../../services/strategyEffectivenessEngine';

interface StrategyEffectivenessDashboardProps {
  bots: BotModel[];
  orders?: Order[];
  tickers: CryptoTicker[];
  mode?: Mode;
  testWalletState?: IsolatedTestWalletState;
  language?: Language;
  onDeployStrategy?: (draft: AiBotDraft) => void;
  onOpenCreateBot?: (symbol?: string) => void;
  onOpenBacktest?: () => void;
  onOptimizeWeakBot?: (botId: string) => void;
}

type LeaderboardSortKey =
  | 'netPnlUsd'
  | 'roiPercent'
  | 'winRate'
  | 'profitFactor'
  | 'tradesCount'
  | 'botName';

const COPY: Record<
  Language,
  {
    kicker: string;
    title: string;
    subtitle: string;
    matrixTitle: string;
    matrixHint: string;
    leaderboardTitle: string;
    leaderboardSubtitle: string;
    topBotLabel: string;
    topPairLabel: string;
    topStrategyLabel: string;
    weakestLabel: string;
    deployBest: string;
    cloneConfig: string;
    emptyTitle: string;
    emptyDesc: string;
    createBotBtn: string;
    openBacktestBtn: string;
    untraded: string;
    inspectedCell: string;
    allStrategiesToggle: string;
    activeOnlyToggle: string;
  }
> = {
  en: {
    kicker: 'Configuration Analytics',
    title: 'Strategy Effectiveness Dashboard',
    subtitle:
      'Compare live realized and open performance across strategies, trading pairs, and bot parameters to isolate your highest-expectancy setups.',
    matrixTitle: 'Strategy × Pair Colored Intensity Matrix',
    matrixHint: 'Click any populated cell to inspect parameters and clone its winning configuration.',
    leaderboardTitle: 'Bot Configuration Leaderboard',
    leaderboardSubtitle: 'Exact parameter sets ranked by observed performance.',
    topBotLabel: 'Top Performing Bot',
    topPairLabel: 'Most Profitable Pair',
    topStrategyLabel: 'Leading Strategy',
    weakestLabel: 'Needs Review / Portfolio PF',
    deployBest: 'Clone Top Config',
    cloneConfig: 'Clone Config',
    emptyTitle: 'No Matching Bots in This Scope',
    emptyDesc:
      'Create or resume bots in this mode to populate the Strategy × Pair intensity matrix with real execution telemetry.',
    createBotBtn: 'Create Trading Bot',
    openBacktestBtn: 'Run Backtest First',
    untraded: 'Untraded',
    inspectedCell: 'Selected Matrix Cell',
    allStrategiesToggle: 'Show All 8 Strategies',
    activeOnlyToggle: 'Active Strategies Only',
  },
  ta: {
    kicker: 'உத்தி செயல்திறன் பகுப்பாய்வு',
    title: 'Strategy Effectiveness Dashboard',
    subtitle:
      'எந்த Bot, Pair மற்றும் அமைப்பு (TP/SL/Leverage) அதிக லாபம் தருகிறது என்பதை நிற அடர்த்தி அட்டவணையில் (Intensity Matrix) ஒப்பிட்டுத் தேர்ந்தெடுக்கவும்.',
    matrixTitle: 'உத்தி × ஜோடி (Strategy × Pair) நிற அடர்த்தி அணி',
    matrixHint: 'ஏதேனும் ஒரு கட்டத்தை கிளிக் செய்து அதன் அமைப்புகளைப் பார்த்து நகலெடுக்கவும்.',
    leaderboardTitle: 'Bot அமைப்புகளின் தரவரிசை (Leaderboard)',
    leaderboardSubtitle: 'நடைமுறை வர்த்தக முடிவுகளின்படி வரிசைப்படுத்தப்பட்டது.',
    topBotLabel: 'சிறந்த Bot',
    topPairLabel: 'அதிக லாப Pair',
    topStrategyLabel: 'சிறந்த உத்தி',
    weakestLabel: 'கவனம் தேவை / Profit Factor',
    deployBest: 'சிறந்த அமைப்பை இயக்கு',
    cloneConfig: 'நகலெடு',
    emptyTitle: 'இந்தப் பிரிவில் Bot இல்லை',
    emptyDesc:
      'உத்தி மற்றும் Pair செயல்திறனைப் பார்க்க முதலில் ஒரு Bot உருவாக்கவும் அல்லது Backtest செய்யவும்.',
    createBotBtn: 'புதிய Bot உருவாக்கு',
    openBacktestBtn: 'Backtest பார்க்க',
    untraded: 'வர்த்தகம் இல்லை',
    inspectedCell: 'தேர்ந்தெடுத்த கட்டம்',
    allStrategiesToggle: 'அனைத்து 8 உத்திகள்',
    activeOnlyToggle: 'செயலில் உள்ளவை மட்டும்',
  },
  si: {
    kicker: 'උපායමාර්ග කාර්යසාධන විශ්ලේෂණය',
    title: 'Strategy Effectiveness Dashboard',
    subtitle:
      'වැඩිම ලාභ ලබන බොට්, යුගල සහ සැකසුම් වර්ණ තීව්‍රතා අනුකෘතියක් හරහා හඳුනා ගන්න.',
    matrixTitle: 'උපායමාර්ග × යුගල වර්ණ තීව්‍රතා අනුකෘතිය',
    matrixHint: 'සැකසුම් පරීක්ෂා කිරීමට සහ පිටපත් කිරීමට ඕනෑම කොටුවක් ක්ලික් කරන්න.',
    leaderboardTitle: 'බොට් සැකසුම් ශ්‍රේණිගත කිරීම',
    leaderboardSubtitle: 'සැබෑ වෙළඳ ප්‍රතිඵල අනුව පෙළගස්වා ඇත.',
    topBotLabel: 'හොඳම බොට්',
    topPairLabel: 'වැඩිම ලාභ යුගලය',
    topStrategyLabel: 'ප්‍රමුඛ උපායමාර්ගය',
    weakestLabel: 'සමාලෝචනය / Profit Factor',
    deployBest: 'හොඳම සැකසුම යොදන්න',
    cloneConfig: 'පිටපත් කරන්න',
    emptyTitle: 'මෙම කොටසේ බොට් නොමැත',
    emptyDesc:
      'මෙම වගුව පිරවීම සඳහා පළමුව බොට් එකක් සාදන්න හෝ Backtest එකක් ධාවනය කරන්න.',
    createBotBtn: 'නව බොට් සාදන්න',
    openBacktestBtn: 'Backtest බලන්න',
    untraded: 'ගනුදෙනු නැත',
    inspectedCell: 'තෝරාගත් කොටුව',
    allStrategiesToggle: 'උපායමාර්ග 8ම පෙන්වන්න',
    activeOnlyToggle: 'සක්‍රීය ඒවා පමණි',
  },
};

function getContrastTextColor(bgHex: string): string {
  const rgb = d3.color(bgHex)?.rgb();
  if (!rgb) return '#f8fafc';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.54 ? '#020617' : '#f8fafc';
}

function formatUsd(val: number): string {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val >= 0 ? '+' : '-'}$${formatted}`;
}

function formatCellPrimaryMetric(
  cell: StrategyEffectivenessCell,
  metric: EffectivenessMetric
): string {
  if (!cell.hasData || cell.value === null) return '—';
  if (metric === 'net_pnl_usd') return formatUsd(cell.netPnlUsd);
  if (metric === 'roi_percent') return `${cell.roiPercent >= 0 ? '+' : ''}${cell.roiPercent.toFixed(1)}%`;
  if (metric === 'win_rate') return `${cell.winRate.toFixed(0)}%`;
  return `${cell.profitFactor.toFixed(2)}x`;
}

function getTierDisplay(tier: EffectivenessTier): { label: string; textClass: string } {
  switch (tier) {
    case 'ELITE':
      return { label: 'Elite Performer', textClass: 'text-emerald-400' };
    case 'PROFITABLE':
      return { label: 'Profitable', textClass: 'text-teal-300' };
    case 'BREAKEVEN':
      return { label: 'Breakeven', textClass: 'text-slate-300' };
    case 'UNDERPERFORMING':
      return { label: 'Underperforming', textClass: 'text-rose-400' };
    case 'NO_TRADES':
    default:
      return { label: 'Awaiting Trades', textClass: 'text-slate-500' };
  }
}

export const StrategyEffectivenessDashboard: React.FC<StrategyEffectivenessDashboardProps> = ({
  bots,
  orders = [],
  tickers,
  testWalletState,
  language = 'en',
  onDeployStrategy,
  onOpenCreateBot,
  onOpenBacktest,
}) => {
  const copy = COPY[language] || COPY.en;

  const [dataSource, setDataSource] = useState<EffectivenessDataSource>('MAIN_BOTS');
  const [modeFilter, setModeFilter] = useState<'ALL' | Mode>('ALL');
  const [marketScope, setMarketScope] = useState<EffectivenessMarketScope>('ALL');
  const [metric, setMetric] = useState<EffectivenessMetric>('net_pnl_usd');
  const [showAllStrategies, setShowAllStrategies] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<LeaderboardSortKey>('netPnlUsd');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const hasTestBots = Boolean(testWalletState && testWalletState.bots.length > 0);

  const report = useMemo(
    () =>
      buildStrategyEffectivenessReport({
        bots,
        orders,
        tickers,
        testWalletState,
        dataSource,
        modeFilter,
        marketScope,
        metric,
        includeUnrealized: true,
        showAllStrategies,
        searchQuery,
      }),
    [
      bots,
      orders,
      tickers,
      testWalletState,
      dataSource,
      modeFilter,
      marketScope,
      metric,
      showAllStrategies,
      searchQuery,
    ]
  );

  // D3 diverging or sequential intensity color mapper
  const getCellBackground = useMemo(() => {
    const divergingScale = d3
      .scaleLinear<string>()
      .domain([-1, -0.35, 0, 0.35, 1])
      .range(['#9f1239', '#b45309', '#1e293b', '#0f766e', '#10b981'])
      .clamp(true);

    const sequentialScale = d3
      .scaleLinear<string>()
      .domain([0, 0.35, 0.65, 1])
      .range(['#881337', '#b45309', '#0284c7', '#10b981'])
      .clamp(true);

    return (cell: StrategyEffectivenessCell): string => {
      if (!cell.hasData) return '#0f172a';
      if (metric === 'win_rate' || metric === 'profit_factor') {
        return sequentialScale(cell.intensity);
      }
      return divergingScale(cell.intensity);
    };
  }, [metric]);

  const inspectedCell = useMemo(() => {
    if (selectedCellKey && report.cellMap[selectedCellKey]?.hasData) {
      return report.cellMap[selectedCellKey];
    }
    return report.topCell;
  }, [selectedCellKey, report]);

  const inspectedMatchingBots = useMemo(() => {
    if (!inspectedCell) return [];
    return report.botRankings.filter(
      (b) => b.strategy === inspectedCell.strategy && b.pair === inspectedCell.pair
    );
  }, [inspectedCell, report.botRankings]);

  const sortedRankings = useMemo(() => {
    const list = [...report.botRankings];
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === 'botName') return a.botName.localeCompare(b.botName) * dir;
      const va = a[sortKey];
      const vb = b[sortKey];
      if (va === vb) return b.netPnlUsd - a.netPnlUsd;
      return (va - vb) * dir;
    });
    return list;
  }, [report.botRankings, sortKey, sortDir]);

  const toggleSort = (key: LeaderboardSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'botName' ? 'asc' : 'desc');
    }
  };

  const handleDeployDraft = (draft: AiBotDraft, fallbackPair: string) => {
    if (onDeployStrategy) {
      onDeployStrategy(draft);
    } else if (onOpenCreateBot) {
      onOpenCreateBot(fallbackPair);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Filter Bar */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 mb-1">
              <span className="text-emerald-400 font-semibold">{copy.kicker}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{report.totalBotsCount} bots</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{report.totalSettledTrades} trades</span>
              <span aria-hidden="true">·</span>
              <span
                className={`tabular-nums font-semibold ${
                  report.totalNetPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatUsd(report.totalNetPnlUsd)} Net
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              {copy.title}
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl leading-relaxed">
              {copy.subtitle}
            </p>
          </div>

          {report.topBot && (onDeployStrategy || onOpenCreateBot) && (
            <button
              type="button"
              onClick={() => handleDeployDraft(report.topBot!.cloneDraft, report.topBot!.pair)}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 self-start xl:self-center cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>
                {copy.deployBest} ({report.topBot.pair})
              </span>
            </button>
          )}
        </div>

        {/* Interactive Filter Controls */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {hasTestBots && (
              <div
                role="group"
                aria-label="Data Source"
                className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono"
              >
                <button
                  type="button"
                  onClick={() => {
                    setDataSource('MAIN_BOTS');
                    setSelectedCellKey(null);
                  }}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    dataSource === 'MAIN_BOTS'
                      ? 'bg-slate-800 text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Main Bots
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDataSource('TEST_WALLET');
                    setSelectedCellKey(null);
                  }}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    dataSource === 'TEST_WALLET'
                      ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  $100 Test Wallet
                </button>
              </div>
            )}

            {dataSource === 'MAIN_BOTS' && (
              <div
                role="group"
                aria-label="Execution Mode Filter"
                className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono"
              >
                {(['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setModeFilter(m);
                      setSelectedCellKey(null);
                    }}
                    className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      modeFilter === m
                        ? 'bg-slate-800 text-white font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            <div
              role="group"
              aria-label="Market Scope Filter"
              className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono"
            >
              {(['ALL', 'FUTURES', 'SPOT'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => {
                    setMarketScope(sc);
                    setSelectedCellKey(null);
                  }}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    marketScope === sc
                      ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Matrix Intensity Metric"
              className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono"
            >
              {(
                [
                  { id: 'net_pnl_usd', label: 'Net PnL ($)' },
                  { id: 'roi_percent', label: 'ROI (%)' },
                  { id: 'win_rate', label: 'Win Rate' },
                  { id: 'profit_factor', label: 'Profit Factor' },
                ] as const
              ).map((mOpt) => (
                <button
                  key={mOpt.id}
                  type="button"
                  onClick={() => setMetric(mOpt.id)}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    metric === mOpt.id
                      ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {mOpt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter pair or bot..."
                aria-label="Filter pair or bot"
                className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60 w-44 sm:w-52"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAllStrategies((prev) => !prev)}
              className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {showAllStrategies ? copy.activeOnlyToggle : copy.allStrategiesToggle}
            </button>
          </div>
        </div>
      </section>

      {/* Empty State */}
      {report.totalBotsCount === 0 ? (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-cyan-400">
            <Layers className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-bold text-white">{copy.emptyTitle}</h2>
            <p className="text-xs text-slate-400 leading-relaxed">{copy.emptyDesc}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {onOpenCreateBot && (
              <button
                type="button"
                onClick={() => onOpenCreateBot()}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{copy.createBotBtn}</span>
              </button>
            )}
            {onOpenBacktest && (
              <button
                type="button"
                onClick={onOpenBacktest}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <BarChart2 className="w-4 h-4 text-amber-400" />
                <span>{copy.openBacktestBtn}</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Top Performance Highlights"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {/* 1. Top Performing Bot */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span>{copy.topBotLabel}</span>
                <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              {report.topBot ? (
                <>
                  <div>
                    <div className="text-sm font-bold text-white truncate">
                      {report.topBot.botName}
                    </div>
                    <div className="text-xs font-mono text-slate-400 truncate mt-0.5">
                      {report.topBot.pair} · {report.topBot.leverageLabel}
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1 border-t border-slate-800/70">
                    <span
                      className={`text-lg font-extrabold ${
                        report.topBot.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatUsd(report.topBot.netPnlUsd)}
                    </span>
                    <span className="text-xs text-slate-300">
                      {report.topBot.roiPercent >= 0 ? '+' : ''}
                      {report.topBot.roiPercent.toFixed(1)}% ROI · {report.topBot.winRate.toFixed(0)}% WR
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500">No settled trades yet</div>
              )}
            </div>

            {/* 2. Most Profitable Pair */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span>{copy.topPairLabel}</span>
                <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              {report.topPair ? (
                <>
                  <div>
                    <div className="text-base font-extrabold text-white font-mono">
                      {report.topPair.pair}
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5 tabular-nums">
                      {report.topPair.botCount} bot{report.topPair.botCount === 1 ? '' : 's'} ·{' '}
                      {report.topPair.tradesCount} trades
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1 border-t border-slate-800/70">
                    <span
                      className={`text-lg font-extrabold ${
                        report.topPair.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatUsd(report.topPair.netPnlUsd)}
                    </span>
                    <span className="text-xs text-cyan-300">
                      {report.topPair.winRate.toFixed(0)}% Win · PF {report.topPair.profitFactor.toFixed(2)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500">No pair activity</div>
              )}
            </div>

            {/* 3. Leading Strategy */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span>{copy.topStrategyLabel}</span>
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
              </div>
              {report.topStrategy ? (
                <>
                  <div>
                    <div className="text-sm font-bold text-white truncate">
                      {report.topStrategy.strategyLabel}
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5 tabular-nums">
                      {report.topStrategy.runningCount}/{report.topStrategy.botCount} active ·{' '}
                      {report.topStrategy.winCount}W / {report.topStrategy.lossCount}L
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1 border-t border-slate-800/70">
                    <span
                      className={`text-lg font-extrabold ${
                        report.topStrategy.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatUsd(report.topStrategy.netPnlUsd)}
                    </span>
                    <span className="text-xs text-slate-300">
                      {report.topStrategy.roiPercent >= 0 ? '+' : ''}
                      {report.topStrategy.roiPercent.toFixed(1)}% ROI
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500">No strategy activity</div>
              )}
            </div>

            {/* 4. Weakest / Portfolio Risk Check */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span>{copy.weakestLabel}</span>
                <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
              </div>
              {report.weakestBot && report.weakestBot.netPnlUsd < 0 ? (
                <>
                  <div>
                    <div className="text-sm font-bold text-white truncate">
                      {report.weakestBot.botName}
                    </div>
                    <div className="text-xs font-mono text-slate-400 truncate mt-0.5">
                      {report.weakestBot.pair} · {report.weakestBot.tpSlLabel}
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1 border-t border-slate-800/70">
                    <span className="text-lg font-extrabold text-rose-400">
                      {formatUsd(report.weakestBot.netPnlUsd)}
                    </span>
                    <span className="text-xs text-slate-400">
                      PF {report.weakestBot.profitFactor.toFixed(2)} · {report.weakestBot.winRate.toFixed(0)}% WR
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="text-sm font-bold text-white">Portfolio Expectancy</div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5 tabular-nums">
                      {report.totalWins}W / {report.totalLosses}L settled
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums pt-1 border-t border-slate-800/70">
                    <span className="text-lg font-extrabold text-cyan-300">
                      PF {report.overallProfitFactor.toFixed(2)}
                    </span>
                    <span className="text-xs text-slate-300">
                      {report.overallWinRate.toFixed(1)}% Win Rate
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Colored Intensity Matrix (Strategy x Pair) */}
          <section
            aria-label={copy.matrixTitle}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">{copy.matrixTitle}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{copy.matrixHint}</p>
              </div>

              {/* Continuous Color Intensity Scale Legend */}
              <div className="flex items-center gap-2.5 text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                <span>
                  {metric === 'net_pnl_usd'
                    ? formatUsd(report.domainMin)
                    : metric === 'roi_percent'
                    ? `${report.domainMin.toFixed(0)}%`
                    : metric === 'win_rate'
                    ? `${report.domainMin}%`
                    : `${report.domainMin}x`}
                </span>
                <div
                  aria-hidden="true"
                  className="w-32 sm:w-44 h-2.5 rounded-sm border border-slate-800"
                  style={{
                    background:
                      metric === 'win_rate' || metric === 'profit_factor'
                        ? 'linear-gradient(90deg, #881337 0%, #b45309 35%, #0284c7 65%, #10b981 100%)'
                        : 'linear-gradient(90deg, #9f1239 0%, #b45309 32%, #1e293b 50%, #0f766e 68%, #10b981 100%)',
                  }}
                />
                <span>
                  {metric === 'net_pnl_usd'
                    ? formatUsd(report.domainMax)
                    : metric === 'roi_percent'
                    ? `+${report.domainMax.toFixed(0)}%`
                    : metric === 'win_rate'
                    ? `${report.domainMax}%`
                    : `${report.domainMax.toFixed(1)}x`}
                </span>
              </div>
            </div>

            {report.strategies.length === 0 || report.pairs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 font-mono">
                No Strategy × Pair intersections match the active filters.
              </div>
            ) : (
              <div className="overflow-x-auto pb-1">
                <table className="w-full border-separate border-spacing-1.5 text-xs font-mono tabular-nums min-w-[680px]">
                  <thead>
                    <tr className="text-slate-400">
                      <th className="text-left py-2 px-2.5 font-semibold text-slate-300 w-44">
                        Strategy
                      </th>
                      {report.pairs.map((col) => (
                        <th key={col.pair} className="text-center py-2 px-2 min-w-[96px]">
                          <div className="font-bold text-slate-100 whitespace-nowrap">
                            {col.pair.replace('/USDT', '')}
                            <span className="text-slate-500 font-normal">/USDT</span>
                          </div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              col.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {col.tradesCount > 0 ? formatUsd(col.netPnlUsd) : `${col.botCount} bot`}
                          </div>
                        </th>
                      ))}
                      <th className="text-right py-2 px-3 font-semibold text-slate-300 min-w-[105px]">
                        Strategy Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.strategies.map((row) => (
                      <tr key={row.strategy}>
                        {/* Row Header */}
                        <td className="py-2 px-2.5 bg-slate-950/70 border border-slate-800/80 rounded-lg align-middle">
                          <div className="font-sans font-semibold text-white text-xs truncate max-w-[168px]">
                            {row.strategyLabel}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {row.botCount} bot{row.botCount === 1 ? '' : 's'} · {row.tradesCount} tr
                          </div>
                        </td>

                        {/* Matrix Intensity Cells */}
                        {report.pairs.map((col) => {
                          const cellKey = `${row.strategy}__${col.pair}`;
                          const cell = report.cellMap[cellKey];
                          if (!cell) return <td key={col.pair} />;

                          const bgHex = getCellBackground(cell);
                          const fgHex = cell.hasData ? getContrastTextColor(bgHex) : '#64748b';
                          const isSelected =
                            inspectedCell &&
                            inspectedCell.strategy === cell.strategy &&
                            inspectedCell.pair === cell.pair;

                          return (
                            <td key={col.pair} className="p-0">
                              <button
                                type="button"
                                onClick={() => setSelectedCellKey(cellKey)}
                                disabled={!cell.hasData && cell.botCount === 0}
                                title={
                                  cell.hasData
                                    ? `${cell.strategyLabel} on ${cell.pair}: ${formatUsd(cell.netPnlUsd)} (${cell.roiPercent >= 0 ? '+' : ''}${cell.roiPercent.toFixed(1)}% ROI · ${cell.winRate.toFixed(0)}% Win)`
                                    : `${cell.strategyLabel} on ${cell.pair}: ${copy.untraded}`
                                }
                                style={{
                                  backgroundColor: bgHex,
                                  color: fgHex,
                                }}
                                className={`w-full h-14 px-2 py-1.5 rounded-lg transition-transform duration-150 flex flex-col items-center justify-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                                  cell.hasData || cell.botCount > 0
                                    ? 'cursor-pointer hover:scale-[1.02]'
                                    : 'cursor-default border border-dashed border-slate-800/80'
                                } ${
                                  isSelected
                                    ? 'ring-2 ring-white shadow-md'
                                    : cell.isTopCell
                                    ? 'ring-1 ring-amber-300/90'
                                    : ''
                                }`}
                              >
                                {cell.hasData ? (
                                  <>
                                    <span className="text-xs font-bold leading-tight whitespace-nowrap">
                                      {formatCellPrimaryMetric(cell, metric)}
                                    </span>
                                    <span
                                      className="text-[10px] leading-tight mt-0.5 opacity-85 whitespace-nowrap"
                                    >
                                      {cell.tradesCount}tr · {cell.winRate.toFixed(0)}%W
                                    </span>
                                  </>
                                ) : cell.botCount > 0 ? (
                                  <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                    {cell.botCount} bot · 0tr
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-600">—</span>
                                )}
                              </button>
                            </td>
                          );
                        })}

                        {/* Row Total Summary */}
                        <td className="py-2 px-3 bg-slate-950/70 border border-slate-800/80 rounded-lg text-right align-middle">
                          <div
                            className={`font-bold text-xs ${
                              row.tradesCount === 0 && Math.abs(row.netPnlUsd) < 0.01
                                ? 'text-slate-500'
                                : row.netPnlUsd >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {row.tradesCount > 0 || Math.abs(row.netPnlUsd) >= 0.01
                              ? formatUsd(row.netPnlUsd)
                              : '—'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {row.tradesCount > 0
                              ? `${row.winRate.toFixed(0)}% WR · PF ${row.profitFactor.toFixed(2)}`
                              : 'No closed trades'}
                          </div>
                        </td>
                      </tr>
                    ))}

                    {/* Column Summary Row */}
                    <tr>
                      <td className="py-2 px-2.5 text-slate-400 font-semibold">Pair Totals</td>
                      {report.pairs.map((col) => (
                        <td
                          key={col.pair}
                          className="py-2 px-2 bg-slate-950/50 border border-slate-800/60 rounded-lg text-center"
                        >
                          <div
                            className={`text-[11px] font-bold ${
                              col.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {col.tradesCount > 0 || Math.abs(col.netPnlUsd) >= 0.01
                              ? formatUsd(col.netPnlUsd)
                              : '—'}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {col.tradesCount > 0 ? `${col.winRate.toFixed(0)}% WR` : '0 tr'}
                          </div>
                        </td>
                      ))}
                      <td className="py-2 px-3 bg-slate-950 border border-slate-800 rounded-lg text-right">
                        <div
                          className={`text-xs font-extrabold ${
                            report.totalNetPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatUsd(report.totalNetPnlUsd)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {report.overallWinRate.toFixed(0)}% WR
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Inspected Matrix Cell Detail Panel */}
            {inspectedCell && (inspectedCell.hasData || inspectedCell.botCount > 0) && (
              <div className="pt-4 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 text-xs">
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono text-slate-400 block">
                      {copy.inspectedCell}
                    </span>
                    <div className="font-bold text-white">
                      {inspectedCell.strategyLabel} ·{' '}
                      <span className="text-cyan-300 font-mono">{inspectedCell.pair}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {inspectedCell.bestConfigSummary}
                    </div>
                  </div>

                  <div className="space-y-1 font-mono tabular-nums">
                    <span className="text-[11px] text-slate-400 block">Expectancy &amp; Win Rate</span>
                    <div className="text-slate-200 font-semibold">
                      <span
                        className={
                          inspectedCell.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {formatUsd(inspectedCell.netPnlUsd)}
                      </span>{' '}
                      <span className="text-slate-500">
                        ({inspectedCell.roiPercent >= 0 ? '+' : ''}
                        {inspectedCell.roiPercent.toFixed(1)}% ROI)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {inspectedCell.winCount}W / {inspectedCell.lossCount}L ({inspectedCell.winRate.toFixed(1)}%
                      WR) · Avg {formatUsd(inspectedCell.avgTradePnl)}/trade
                    </div>
                  </div>

                  <div className="space-y-1 font-mono tabular-nums">
                    <span className="text-[11px] text-slate-400 block">Gross Profit vs Loss</span>
                    <div className="text-slate-200 font-semibold">
                      <span className="text-emerald-400">+${inspectedCell.grossProfit.toFixed(2)}</span>
                      <span className="text-slate-600 mx-1.5">/</span>
                      <span className="text-rose-400">-${inspectedCell.grossLoss.toFixed(2)}</span>
                    </div>
                    <div className="text-[11px] text-amber-300">
                      Profit Factor: {inspectedCell.profitFactor.toFixed(2)} · Capital: $
                      {inspectedCell.allocatedCapital.toLocaleString()}
                    </div>
                  </div>
                </div>

                {inspectedMatchingBots[0] && (onDeployStrategy || onOpenCreateBot) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleDeployDraft(
                        inspectedMatchingBots[0].cloneDraft,
                        inspectedCell.pair
                      )
                    }
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 self-start lg:self-center cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {copy.cloneConfig} ({inspectedCell.pair})
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Exact Configuration Leaderboard */}
          <section
            aria-label={copy.leaderboardTitle}
            className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">{copy.leaderboardTitle}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{copy.leaderboardSubtitle}</p>
              </div>
              <div className="text-xs font-mono text-slate-400 tabular-nums">
                Showing {sortedRankings.length} configured bot{sortedRankings.length === 1 ? '' : 's'}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400">
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('botName')}
                        className="inline-flex items-center gap-1 font-semibold hover:text-white cursor-pointer"
                      >
                        <span>Bot &amp; Pair</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-3 font-semibold">Configuration Parameters</th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('tradesCount')}
                        className="inline-flex items-center justify-end gap-1 w-full font-semibold hover:text-white cursor-pointer"
                      >
                        <span>Trades (W/L)</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('winRate')}
                        className="inline-flex items-center justify-end gap-1 w-full font-semibold hover:text-white cursor-pointer"
                      >
                        <span>Win Rate</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('profitFactor')}
                        className="inline-flex items-center justify-end gap-1 w-full font-semibold hover:text-white cursor-pointer"
                      >
                        <span>Profit Factor</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('roiPercent')}
                        className="inline-flex items-center justify-end gap-1 w-full font-semibold hover:text-white cursor-pointer"
                      >
                        <span>ROI %</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('netPnlUsd')}
                        className="inline-flex items-center justify-end gap-1 w-full font-semibold hover:text-white cursor-pointer"
                      >
                        <span>Net PnL</span>
                        <ArrowDownUp className="w-3 h-3 opacity-70" />
                      </button>
                    </th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {sortedRankings.map((row: BotConfigurationRank, idx: number) => {
                    const tierMeta = getTierDisplay(row.effectivenessTier);
                    return (
                      <tr key={row.botId} className="hover:bg-slate-800/35 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-baseline gap-2">
                            <span className="text-slate-500 text-[11px]">#{idx + 1}</span>
                            <div className="min-w-0">
                              <div className="font-sans font-semibold text-white truncate max-w-[200px]">
                                {row.botName}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {row.pair} · {row.mode} · {row.strategyLabel}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-slate-300">
                          <div>{row.leverageLabel}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.tpSlLabel} · {row.trailingLabel}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right text-slate-200">
                          <div>{row.tradesCount}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.winCount}W / {row.lossCount}L
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right text-cyan-300">
                          {row.tradesCount > 0 ? `${row.winRate.toFixed(1)}%` : '—'}
                        </td>

                        <td className="py-3 px-3 text-right text-amber-300">
                          {row.tradesCount > 0 ? row.profitFactor.toFixed(2) : '—'}
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-semibold ${
                            row.roiPercent > 0
                              ? 'text-emerald-400'
                              : row.roiPercent < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {row.roiPercent >= 0 ? '+' : ''}
                          {row.roiPercent.toFixed(2)}%
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-bold ${
                            row.netPnlUsd > 0
                              ? 'text-emerald-400'
                              : row.netPnlUsd < 0
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatUsd(row.netPnlUsd)}
                        </td>

                        <td className="py-3 px-4">
                          <div className={`font-semibold ${tierMeta.textClass}`}>
                            {tierMeta.label}
                          </div>
                          <div className="text-[11px] text-slate-500">{row.status}</div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          {(onDeployStrategy || onOpenCreateBot) && (
                            <button
                              type="button"
                              onClick={() => handleDeployDraft(row.cloneDraft, row.pair)}
                              className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-cyan-300 rounded text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer"
                            >
                              {copy.cloneConfig}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
