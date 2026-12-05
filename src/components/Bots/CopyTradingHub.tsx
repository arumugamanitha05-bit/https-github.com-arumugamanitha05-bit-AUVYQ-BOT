import React, { useMemo, useState } from 'react';
import {
  Copy,
  Share2,
  TrendingUp,
  Users,
  Search,
  Check,
  X,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Sliders,
  ArrowUpRight,
  BarChart2,
} from 'lucide-react';
import {
  BotConfig,
  BotModel,
  CryptoTicker,
  Mode,
  SharedBotStrategy,
  StrategyType,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  buildCopiedBotPartial,
  buildSharedStrategyPayload,
  buildVerifiedBenchmarkStrategy,
  computeCopyTradingOverview,
  CopyMarketFilter,
  CopySortBy,
  deriveWinRatePercent,
  extractPublishableBots,
  filterAndSortSharedStrategies,
} from '../../services/copyTradingService';
import {
  buildAutoGridBounds,
  fetchBacktestCandles,
  runConfiguredBacktest,
} from '../../services/backtestEngine';

interface CopyTradingHubProps {
  bots: BotModel[];
  tickers: CryptoTicker[];
  mode: Mode;
  paperBalance: number;
  futuresPaperBalance: number;
  connectedExchangeName?: string | null;
  connectedDemoExchangeName?: string | null;
  language?: Language;
  sharedStrategies: SharedBotStrategy[];
  currentUserUid?: string;
  currentUserName?: string;
  isAccountApproved?: boolean;
  onLaunchCopiedBot: (botPartial: Partial<BotModel>, sourceStrategy?: SharedBotStrategy) => void;
  onPublishBotToCopyHub?: (strategy: SharedBotStrategy) => Promise<void> | void;
  onUnpublishSharedStrategy?: (shareId: string) => Promise<void> | void;
  initialPublishBot?: BotModel | null;
  onClearInitialPublishBot?: () => void;
}

export const CopyTradingHub: React.FC<CopyTradingHubProps> = ({
  bots = [],
  tickers = [],
  mode,
  paperBalance,
  futuresPaperBalance,
  connectedExchangeName = null,
  connectedDemoExchangeName = null,
  language = 'en',
  sharedStrategies = [],
  currentUserUid,
  currentUserName,
  isAccountApproved = false,
  onLaunchCopiedBot,
  onPublishBotToCopyHub,
  onUnpublishSharedStrategy,
  initialPublishBot = null,
  onClearInitialPublishBot,
}) => {
  const [marketFilter, setMarketFilter] = useState<CopyMarketFilter>('ALL');
  const [sortBy, setSortBy] = useState<CopySortBy>('ROI');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [verifiedBenchmarks, setVerifiedBenchmarks] = useState<SharedBotStrategy[]>([]);
  const [isBenchmarking, setIsBenchmarking] = useState<boolean>(false);
  const [benchmarkNote, setBenchmarkNote] = useState<string | null>(null);

  // Copy modal state
  const [copyTarget, setCopyTarget] = useState<SharedBotStrategy | null>(null);
  const [copyOrigin, setCopyOrigin] = useState<'COMMUNITY' | 'MY_BOT' | 'BACKTEST_TEMPLATE'>('COMMUNITY');
  const [copyName, setCopyName] = useState<string>('');
  const [copyCapital, setCopyCapital] = useState<string>('250');
  const [copyTp, setCopyTp] = useState<string>('3.0');
  const [copySl, setCopySl] = useState<string>('3.5');
  const [copyLeverage, setCopyLeverage] = useState<number>(3);
  const [copyFuturesSide, setCopyFuturesSide] = useState<'AUTO' | 'LONG' | 'SHORT'>('AUTO');

  // Publish modal state
  const [publishBot, setPublishBot] = useState<BotModel | null>(initialPublishBot);
  const [publishTitle, setPublishTitle] = useState<string>('');
  const [publishDesc, setPublishDesc] = useState<string>('');
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialPublishBot) {
      setPublishBot(initialPublishBot);
      setPublishTitle(initialPublishBot.name);
      setPublishDesc('');
    }
  }, [initialPublishBot]);

  const safeSharedStrategies = Array.isArray(sharedStrategies) ? sharedStrategies.filter(Boolean) : [];
  const safeBots = Array.isArray(bots) ? bots.filter(Boolean) : [];

  const combinedCatalog = useMemo(() => {
    const map = new Map<string, SharedBotStrategy>();
    for (const item of safeSharedStrategies) {
      map.set(item.shareId, item);
    }
    for (const bench of verifiedBenchmarks) {
      if (!map.has(bench.shareId)) {
        map.set(bench.shareId, bench);
      }
    }
    return Array.from(map.values());
  }, [sharedStrategies, verifiedBenchmarks]);

  const filteredStrategies = useMemo(
    () =>
      filterAndSortSharedStrategies(combinedCatalog, {
        marketFilter,
        searchQuery,
        sortBy,
      }),
    [combinedCatalog, marketFilter, searchQuery, sortBy]
  );

  const overview = useMemo(
    () => computeCopyTradingOverview(combinedCatalog),
    [combinedCatalog]
  );

  const publishableBots = useMemo(() => extractPublishableBots(safeBots), [bots]);

  const myPublishedByBotId = useMemo(() => {
    const map = new Map<string, SharedBotStrategy>();
    for (const item of safeSharedStrategies) {
      if (currentUserUid && item.ownerUid === currentUserUid && item.sourceBotId) {
        map.set(item.sourceBotId, item);
      }
    }
    return map;
  }, [sharedStrategies, currentUserUid]);

  const handleOpenCopyModal = (
    item: SharedBotStrategy,
    origin: 'COMMUNITY' | 'MY_BOT' | 'BACKTEST_TEMPLATE'
  ) => {
    const isFutures = item.strategy === 'FUTURES_GRID';
    const maxAvail = isFutures && mode === 'PAPER' ? futuresPaperBalance : paperBalance;
    const defaultCap = Math.min(
      Math.max(50, Math.round(item.config.investmentAmount || 250)),
      Math.max(50, Math.floor(maxAvail))
    );
    setCopyTarget(item);
    setCopyOrigin(origin);
    setCopyName(`Copy · ${item.title}`.slice(0, 80));
    setCopyCapital(String(defaultCap > 0 ? defaultCap : 250));
    setCopyTp(String(item.config.takeProfitPercent ?? (isFutures ? 6.0 : 3.0)));
    setCopySl(String(item.config.stopLossPercent ?? (isFutures ? 5.0 : 3.5)));
    setCopyLeverage(item.config.leverage || 3);
    setCopyFuturesSide(item.config.futuresSide || 'AUTO');
  };

  const handleMirrorOwnBot = (bot: BotModel) => {
    const snapshot = buildSharedStrategyPayload({
      bot,
      ownerUid: currentUserUid || 'local_trader',
      ownerDisplayName: currentUserName || (language === 'ta' ? 'என் போட்' : 'My Portfolio Bot'),
    });
    handleOpenCopyModal({ ...snapshot, sourceKind: 'MY_BOT' }, 'MY_BOT');
  };

  const handleRunLiveBenchmarks = async () => {
    if (isBenchmarking) return;
    setIsBenchmarking(true);
    setBenchmarkNote(null);
    try {
      const topTickers = tickers.slice(0, 3);
      if (topTickers.length === 0) {
        setBenchmarkNote(
          language === 'ta'
            ? 'சந்தை ஜோடிகள் கிடைக்கவில்லை.'
            : 'No active market pairs loaded.'
        );
        return;
      }

      const plan: { ticker: CryptoTicker; strategy: StrategyType }[] = [
        { ticker: topTickers[0], strategy: 'REAL_SMART_CONFLUENCE' },
        { ticker: topTickers[Math.min(1, topTickers.length - 1)], strategy: 'GRID' },
        { ticker: topTickers[Math.min(2, topTickers.length - 1)], strategy: 'FUTURES_GRID' },
      ];

      const results: SharedBotStrategy[] = [];
      for (const entry of plan) {
        const candlePack = await fetchBacktestCandles(
          entry.ticker.symbol,
          '30D',
          '1h',
          entry.strategy
        );
        const bounds = buildAutoGridBounds(candlePack.candles, entry.ticker.price);
        const cfg: BotConfig =
          entry.strategy === 'FUTURES_GRID'
            ? {
                investmentAmount: 300,
                lowerPrice: bounds.lowerPrice,
                upperPrice: bounds.upperPrice,
                gridCount: 8,
                leverage: 3,
                marginType: 'ISOLATED',
                takeProfitPercent: 6.0,
                stopLossPercent: 4.5,
                trailingStopEnabled: true,
                trailingStopPercent: 0.9,
              }
            : {
                investmentAmount: 500,
                lowerPrice: bounds.lowerPrice,
                upperPrice: bounds.upperPrice,
                gridCount: 8,
                spacing: 'ARITHMETIC',
                takeProfitPercent: 3.0,
                stopLossPercent: 3.5,
                trailingStopEnabled: true,
                trailingStopPercent: 0.8,
                trailingUpGridEnabled: entry.strategy === 'GRID',
              };

        const bt = runConfiguredBacktest(
          {
            pair: entry.ticker.symbol,
            strategy: entry.strategy,
            period: '30D',
            interval: '1h',
            initialBalance: cfg.investmentAmount,
            config: cfg,
          },
          candlePack.candles,
          candlePack.source
        );

        results.push(
          buildVerifiedBenchmarkStrategy({
            pair: entry.ticker.symbol,
            strategy: entry.strategy,
            ticker: entry.ticker,
            backtest: bt,
            config: cfg,
          })
        );
      }

      setVerifiedBenchmarks(results);
      setBenchmarkNote(
        language === 'ta'
          ? `${results.length} உத்திகள் 30D நேரடி Binance candles மூலம் சோதிக்கப்பட்டு தயாராக உள்ளன.`
          : `Verified ${results.length} live 30D Binance candle strategies ready to copy.`
      );
    } catch (err) {
      setBenchmarkNote(err instanceof Error ? err.message : 'Live benchmark check failed.');
    } finally {
      setIsBenchmarking(false);
    }
  };

  const handleConfirmCopyLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!copyTarget) return;

    const parsedCap = Math.max(10, Number(copyCapital) || 250);
    const parsedTp = Number.isFinite(Number(copyTp)) ? Number(copyTp) : undefined;
    const parsedSl = Number.isFinite(Number(copySl)) ? Number(copySl) : undefined;
    const tickerPrice = tickers.find((t) => t.symbol === copyTarget.pair)?.price;

    const draftPartial = buildCopiedBotPartial({
      source: copyTarget,
      investmentAmount: parsedCap,
      currentPrice: tickerPrice,
      takeProfitPercent: parsedTp,
      stopLossPercent: parsedSl,
      leverage: copyTarget.strategy === 'FUTURES_GRID' ? copyLeverage : undefined,
      futuresSide: copyTarget.strategy === 'FUTURES_GRID' ? copyFuturesSide : undefined,
      customName: copyName.trim() || undefined,
      sourceOrigin: copyOrigin,
    });

    onLaunchCopiedBot({ ...draftPartial, mode }, copyTarget);
    setCopyTarget(null);
  };

  const handleConfirmPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publishBot || !onPublishBotToCopyHub || !currentUserUid) return;
    setIsPublishing(true);
    setPublishFeedback(null);
    try {
      const existing = myPublishedByBotId.get(publishBot.id);
      const payload = buildSharedStrategyPayload({
        bot: publishBot,
        ownerUid: currentUserUid,
        ownerDisplayName: currentUserName || 'AUVYQ Trader',
        title: publishTitle.trim() || publishBot.name,
        description: publishDesc.trim() || undefined,
        existingShareId: existing?.shareId,
        existingCopyCount: existing?.copyCount ?? 0,
        existingCreatedAtIso: existing?.createdAtIso,
        isPublic: true,
      });
      await onPublishBotToCopyHub(payload);
      setPublishFeedback(
        language === 'ta'
          ? 'உங்கள் உத்தி Copy Trading Hub-ல் வெற்றிகரமாக வெளியிடப்பட்டது!'
          : 'Strategy published to the live Copy Trading Hub.'
      );
      setPublishBot(null);
      if (onClearInitialPublishBot) onClearInitialPublishBot();
    } catch (err) {
      setPublishFeedback(err instanceof Error ? err.message : 'Failed to publish strategy.');
    } finally {
      setIsPublishing(false);
    }
  };

  const activeExchangeName =
    mode === 'LIVE' ? connectedExchangeName : mode === 'DEMO' ? connectedDemoExchangeName : 'PAPER';
  const missingExchangeKey = (mode === 'DEMO' || mode === 'LIVE') && !activeExchangeName;
  const isTargetFutures = copyTarget?.strategy === 'FUTURES_GRID';
  const copyAvailBalance = isTargetFutures && mode === 'PAPER' ? futuresPaperBalance : paperBalance;
  const parsedCopyCapNum = Number(copyCapital) || 0;
  const copyBalanceInsufficient =
    parsedCopyCapNum < (isTargetFutures ? 50 : 10) || parsedCopyCapNum > copyAvailBalance;

  return (
    <div className="space-y-6">
      {/* Header & Overview Metrics */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono text-cyan-400">
              {language === 'ta'
                ? 'காப்பி ட்ரேடிங் · சமூக & நேரடி உத்தி நகல்'
                : 'Copy Trading · Verified Strategy Replication'}
            </p>
            <h2 className="text-xl font-bold text-white tracking-tight">
              {language === 'ta'
                ? 'லாபகரமான போட் உத்திகளை 1-கிளிக்கில் பின்பற்றவும்'
                : 'Follow & Replicate Profitable Bot Strategies'}
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl">
              {language === 'ta'
                ? 'மற்ற டிரேடர்களின் பகிரப்பட்ட போட்கள், 30D நேரடி Binance candle சோதனைகள், அல்லது உங்கள் சொந்த சிறந்த போட்களை உங்கள் மூலதன அளவிற்கு ஏற்ப உடனே இயக்கலாம்.'
                : 'Clone community-shared trader bots, 30D live-candle verified templates, or mirror your own winning bots with custom capital allocation and risk overrides.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRunLiveBenchmarks}
            disabled={isBenchmarking}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBenchmarking ? 'animate-spin' : ''}`} />
            <span>
              {isBenchmarking
                ? language === 'ta'
                  ? 'சோதிக்கிறது...'
                  : 'Verifying Live Candles...'
                : language === 'ta'
                ? 'நேரடி 30D உத்திகளை சோதிக்கவும்'
                : 'Verify Live 30D Strategies'}
            </span>
          </button>
        </div>

        {/* 4-column tabular KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800">
          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">
              {language === 'ta' ? 'பகிரப்பட்ட உத்திகள்' : 'Available Strategies'}
            </span>
            <span className="text-lg font-bold text-white font-mono tabular-nums">
              {overview.totalStrategies}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">
              {language === 'ta' ? 'சராசரி வெற்றி விகிதம்' : 'Avg Win Rate'}
            </span>
            <span className="text-lg font-bold text-cyan-400 font-mono tabular-nums">
              {overview.avgWinRate.toFixed(1)}%
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">
              {language === 'ta' ? 'சிறந்த ROI %' : 'Best ROI'}
            </span>
            <span
              className={`text-lg font-bold font-mono tabular-nums ${
                overview.bestRoiPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {overview.bestRoiPercent >= 0 ? '+' : ''}
              {overview.bestRoiPercent.toFixed(2)}%
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">
              {language === 'ta' ? 'மொத்த நகல்கள்' : 'Community Copies'}
            </span>
            <span className="text-lg font-bold text-amber-300 font-mono tabular-nums">
              {overview.totalCopies}
            </span>
          </div>
        </div>

        {benchmarkNote && (
          <div className="text-xs text-cyan-300 font-mono bg-cyan-950/30 border border-cyan-500/30 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{benchmarkNote}</span>
            <button
              type="button"
              onClick={() => setBenchmarkNote(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss benchmark message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {publishFeedback && (
          <div className="text-xs text-emerald-300 font-mono bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{publishFeedback}</span>
            <button
              type="button"
              onClick={() => setPublishFeedback(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss publish feedback"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Exchange key safeguard notice in DEMO/LIVE */}
      {missingExchangeKey ? (
        <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {language === 'ta'
              ? `${mode} mode-ல் Copy Bots இயக்க Settings-ல் ${mode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} API Key & Secret இணைக்கவும்.`
              : `Copy Trading in ${mode} mode requires a connected ${mode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} API Key & Secret in Settings.`}
          </span>
        </div>
      ) : mode === 'LIVE' && (
        <div className="bg-amber-950/35 border border-amber-500/40 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>LIVE REAL-MONEY COPY MODE ({activeExchangeName}):</strong> Copied bots deploy signed real-money orders on your connected Mainnet exchange.
          </span>
        </div>
      )}

      {/* Community & Live-Verified Strategies Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mr-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>
                {language === 'ta'
                  ? 'சமூக & நேரடி சோதனை உத்திகள்'
                  : 'Community & Live-Verified Strategies'}
              </span>
            </h3>

            {/* Market filter segmented buttons */}
            <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
              {(['ALL', 'SPOT', 'FUTURES'] as const).map((mkt) => (
                <button
                  key={mkt}
                  type="button"
                  onClick={() => setMarketFilter(mkt)}
                  className={`px-3 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    marketFilter === mkt
                      ? 'bg-slate-800 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {mkt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={language === 'ta' ? 'நாணயம் / உத்தி தேடுக...' : 'Search pair or strategy...'}
                className="bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none w-48"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Clear strategy search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CopySortBy)}
              aria-label="Sort copyable strategies"
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ROI">{language === 'ta' ? 'அதிக ROI %' : 'Sort: Highest ROI %'}</option>
              <option value="WIN_RATE">{language === 'ta' ? 'அதிக Win Rate' : 'Sort: Win Rate'}</option>
              <option value="MOST_COPIED">{language === 'ta' ? 'அதிகம் நகலெடுக்கப்பட்டது' : 'Sort: Most Copied'}</option>
              <option value="PNL">{language === 'ta' ? 'மொத்த PnL' : 'Sort: Net PnL ($)'}</option>
            </select>
          </div>
        </div>

        {/* Empty state or Grid */}
        {filteredStrategies.length === 0 ? (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center space-y-3">
            <BarChart2 className="w-9 h-9 text-slate-600 mx-auto" />
            <h4 className="text-sm font-bold text-white">
              {language === 'ta'
                ? 'இப்போது பகிரப்பட்ட உத்திகள் இல்லை'
                : 'No Shared Strategies Published Yet'}
            </h4>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              {language === 'ta'
                ? 'பொய்யான தரவுகள் இங்கே காட்டப்படாது. நேரடி 30D Binance candle சோதனைகளை இயக்க மேலே உள்ள "நேரடி 30D உத்திகளை சோதிக்கவும்" பொத்தானை அழுத்தவும், அல்லது கீழே உங்கள் சிறந்த போட்டினை பகிரவும்.'
                : 'No synthetic leaderboard data is fabricated here. Run live 30D Binance candle verification above to benchmark real strategies, or publish one of your own profitable bots below.'}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRunLiveBenchmarks}
                disabled={isBenchmarking}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg cursor-pointer"
              >
                {language === 'ta' ? '30D நேரடி சோதனை இயக்கு' : 'Run Live 30D Verification'}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStrategies.map((item) => {
              const isMine = Boolean(currentUserUid && item.ownerUid === currentUserUid);
              const isBenchmark = item.sourceKind === 'BACKTEST_TEMPLATE';
              return (
                <div
                  key={item.shareId}
                  className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between space-y-4 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span className="text-cyan-400 font-semibold">{item.pair}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.strategy}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.marketType}{item.config.leverage ? ` ${item.config.leverage}x` : ''}</span>
                        {isBenchmark && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400">30D Candle Verified</span>
                          </>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-white truncate">{item.title}</h4>
                      <p className="text-xs text-slate-400 line-clamp-2">{item.description}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[10px] font-mono text-slate-500 block">ROI</span>
                      <span
                        className={`text-base font-bold font-mono tabular-nums ${
                          item.pnlPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.pnlPercent >= 0 ? '+' : ''}
                        {item.pnlPercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  {/* Clean tabular metrics row */}
                  <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-slate-800/80 text-xs font-mono">
                    <div>
                      <span className="text-[10px] text-slate-500 block">WIN RATE</span>
                      <span className="text-cyan-300 font-semibold tabular-nums">
                        {item.winRate.toFixed(1)}%
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">NET PnL</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          item.totalPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.totalPnL >= 0 ? '+' : ''}${item.totalPnL.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">TRADES</span>
                      <span className="text-slate-200 font-semibold tabular-nums">
                        {item.tradesExecuted}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 block">COPIERS</span>
                      <span className="text-amber-300 font-semibold tabular-nums">
                        {item.copyCount}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[11px] font-mono text-slate-400 truncate max-w-[200px]">
                      {language === 'ta' ? 'உருவாக்கியவர்' : 'Creator'}:{' '}
                      <span className="text-slate-200">{item.ownerDisplayName}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isMine && onUnpublishSharedStrategy && (
                        <button
                          type="button"
                          onClick={() => void onUnpublishSharedStrategy(item.shareId)}
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 hover:border-rose-500/40 rounded-lg text-xs font-mono flex items-center gap-1 cursor-pointer"
                          title="Remove from Copy Hub"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{language === 'ta' ? 'நீக்கு' : 'Unpublish'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={missingExchangeKey}
                        onClick={() =>
                          handleOpenCopyModal(
                            item,
                            isBenchmark ? 'BACKTEST_TEMPLATE' : 'COMMUNITY'
                          )
                        }
                        className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{language === 'ta' ? 'உத்தியை நகலெடு' : 'Copy Strategy'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: My Bots — 1-Click Mirror or Share to Community Hub */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>
                {language === 'ta'
                  ? 'என் போட்கள் — Mirror அல்லது சமூகத்தில் பகிர்க'
                  : 'My Bots — 1-Click Mirror or Publish to Hub'}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {language === 'ta'
                ? 'உங்கள் லாபகரமான போட்டினை வேறு மூலதனத்தில் நகலெடுக்கலாம் அல்லது மற்ற டிரேடர்கள் நகலெடுக்க Hub-ல் பகிரலாம் (API keys பகிரப்படாது).'
                : 'Clone any of your own bots with new capital/risk settings, or share a sanitized strategy snapshot to the public Copy Hub.'}
            </p>
          </div>
        </div>

        {publishableBots.length === 0 ? (
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-6 text-center text-xs text-slate-400">
            {language === 'ta'
              ? 'முதலில் "Active Bots" பிரிவில் ஒரு போட் உருவாக்கவும்.'
              : 'Create a strategy bot first to mirror or publish it to Copy Trading.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                  <th className="py-2.5 pr-3">Bot / Pair</th>
                  <th className="py-2.5 px-3">Strategy</th>
                  <th className="py-2.5 px-3 text-right">Win Rate</th>
                  <th className="py-2.5 px-3 text-right">PnL / ROI</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {publishableBots.map((bot) => {
                  const winRate = deriveWinRatePercent(bot.winCount, bot.lossCount);
                  const alreadyShared = myPublishedByBotId.get(bot.id);
                  return (
                    <tr key={bot.id} className="hover:bg-slate-950/60 transition-colors">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-white">{bot.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {bot.pair} · ${Number(bot.config?.investmentAmount || 0).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-cyan-300">
                        {bot.strategy}
                        {bot.strategy === 'FUTURES_GRID' ? ` (${bot.config?.leverage || 3}x)` : ''}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {winRate.toFixed(1)}% ({bot.tradesExecuted})
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          bot.totalPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {bot.totalPnL >= 0 ? '+' : ''}${bot.totalPnL.toFixed(2)} ({bot.pnlPercent >= 0 ? '+' : ''}
                        {bot.pnlPercent.toFixed(1)}%)
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={missingExchangeKey}
                            onClick={() => handleMirrorOwnBot(bot)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-cyan-400" />
                            <span>{language === 'ta' ? 'நகலெடு' : 'Mirror'}</span>
                          </button>

                          {onPublishBotToCopyHub && (
                            <button
                              type="button"
                              disabled={!currentUserUid || !isAccountApproved}
                              onClick={() => {
                                setPublishBot(bot);
                                setPublishTitle(alreadyShared?.title || bot.name);
                                setPublishDesc(alreadyShared?.description || '');
                              }}
                              title={
                                !currentUserUid || !isAccountApproved
                                  ? 'Sign in with an approved account to share strategies to the public Hub'
                                  : alreadyShared
                                  ? 'Update published strategy metrics'
                                  : 'Share strategy to Copy Trading Hub'
                              }
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                alreadyShared
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                              }`}
                            >
                              <Share2 className="w-3 h-3" />
                              <span>
                                {alreadyShared
                                  ? language === 'ta'
                                    ? `பகிரப்பட்டது (${alreadyShared.copyCount})`
                                    : `Shared (${alreadyShared.copyCount})`
                                  : language === 'ta'
                                  ? 'பகிர்க'
                                  : 'Publish'}
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Copy & Customize Strategy Modal */}
      {copyTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Copy Strategy Configuration"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-mono text-cyan-400">
                  {copyTarget.pair} · {copyTarget.strategy} · {copyTarget.marketType}
                </p>
                <h3 className="text-base font-bold text-white">
                  {language === 'ta' ? 'உத்தியை நகலெடுத்து இயக்குக' : 'Configure & Launch Copied Bot'}
                </h3>
                <p className="text-xs text-slate-400">
                  {language === 'ta' ? 'மூலம்' : 'Source'}: {copyTarget.title} ({copyTarget.ownerDisplayName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCopyTarget(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                aria-label="Close copy dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCopyLaunch} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">
                  {language === 'ta' ? 'புதிய போட் பெயர்' : 'Copied Bot Name'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={copyName}
                  onChange={(e) => setCopyName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-mono mb-1">
                  <span className="text-slate-400">
                    {isTargetFutures
                      ? language === 'ta'
                        ? 'Futures Margin (USDT)'
                        : 'Futures Margin Allocation (USDT)'
                      : language === 'ta'
                      ? 'மூலதனம் (USDT)'
                      : 'Spot Capital Allocation (USDT)'}
                  </span>
                  <span className="text-emerald-400 tabular-nums">
                    Avail: ${copyAvailBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <input
                  type="number"
                  required
                  step="1"
                  min={isTargetFutures ? 50 : 10}
                  max={Math.max(100, Math.floor(copyAvailBalance))}
                  value={copyCapital}
                  onChange={(e) => setCopyCapital(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 text-sm font-mono font-bold text-white tabular-nums focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCopyCapital(String(amt))}
                      className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-[11px] font-mono text-slate-300 cursor-pointer"
                    >
                      ${amt}
                    </button>
                  ))}
                  {copyAvailBalance >= 40 && (
                    <button
                      type="button"
                      onClick={() => setCopyCapital(String(Math.floor(copyAvailBalance * 0.25)))}
                      className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-[11px] font-mono text-cyan-300 cursor-pointer"
                    >
                      25% (${Math.floor(copyAvailBalance * 0.25)})
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-slate-400 mb-1">
                    Take Profit (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="200"
                    value={copyTp}
                    onChange={(e) => setCopyTp(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono text-slate-400 mb-1">
                    Stop Loss (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={isTargetFutures ? '1.5' : '0'}
                    max="80"
                    value={copySl}
                    onChange={(e) => setCopySl(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              {isTargetFutures && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Isolated Leverage (2x–10x)
                    </label>
                    <input
                      type="range"
                      min={2}
                      max={10}
                      step={1}
                      value={copyLeverage}
                      onChange={(e) => setCopyLeverage(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                    <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                      {copyLeverage}x ISOLATED
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Futures Side
                    </label>
                    <select
                      value={copyFuturesSide}
                      onChange={(e) =>
                        setCopyFuturesSide(e.target.value as 'AUTO' | 'LONG' | 'SHORT')
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none"
                    >
                      <option value="AUTO">AUTO (Signal Driven)</option>
                      <option value="LONG">LONG Only</option>
                      <option value="SHORT">SHORT Only</option>
                    </select>
                  </div>
                </div>
              )}

              {copyBalanceInsufficient && (
                <p className="text-xs text-rose-400 font-mono">
                  {parsedCopyCapNum > copyAvailBalance
                    ? `Allocation exceeds available ${isTargetFutures && mode === 'PAPER' ? 'Futures Margin' : mode} balance.`
                    : `Minimum allocation is $${isTargetFutures ? 50 : 10} USDT.`}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCopyTarget(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg cursor-pointer"
                >
                  {language === 'ta' ? 'ரத்துசெய்' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={copyBalanceInsufficient || missingExchangeKey}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>{language === 'ta' ? 'Copy & போட் இயக்கு' : 'Copy & Launch Bot'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Publish Strategy to Community Copy Hub Modal */}
      {publishBot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Publish Strategy to Copy Hub"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-mono text-cyan-400">
                  {publishBot.pair} · {publishBot.strategy}
                </p>
                <h3 className="text-base font-bold text-white">
                  {language === 'ta' ? 'Copy Hub-ல் உத்தியை பகிர்க' : 'Publish Strategy Snapshot'}
                </h3>
                <p className="text-xs text-slate-400">
                  {language === 'ta'
                    ? 'உங்கள் API key, email அல்லது wallet இருப்பு எதுவும் பகிரப்படாது.'
                    : 'Only sanitized strategy parameters & PnL metrics are shared—never email or API keys.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPublishBot(null);
                  if (onClearInitialPublishBot) onClearInitialPublishBot();
                }}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                aria-label="Close publish dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPublish} className="space-y-3">
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">
                  {language === 'ta' ? 'உத்தி தலைப்பு' : 'Strategy Title'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={publishTitle}
                  onChange={(e) => setPublishTitle(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">
                  {language === 'ta' ? 'குறிப்பு / விளக்கம்' : 'Notes (optional)'}
                </label>
                <textarea
                  rows={3}
                  maxLength={350}
                  value={publishDesc}
                  onChange={(e) => setPublishDesc(e.target.value)}
                  placeholder={
                    language === 'ta'
                      ? 'எந்த சந்தை நிலையில் சிறப்பாக செயல்படும்...'
                      : 'Best market condition, trailing SL rationale, or timeframe notes...'
                  }
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setPublishBot(null);
                    if (onClearInitialPublishBot) onClearInitialPublishBot();
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg cursor-pointer"
                >
                  {language === 'ta' ? 'ரத்துசெய்' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isPublishing}
                  className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isPublishing
                      ? 'Publishing...'
                      : language === 'ta'
                      ? 'பகிர் & ஒத்திசை'
                      : 'Publish to Copy Hub'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
