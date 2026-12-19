import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Zap,
  Target,
  ArrowUp,
  ArrowDown,
  Clock,
  History,
  Send,
  Pencil,
  Check,
  X,
  Trash2,
  Play,
  Square,
  RefreshCw,
  Calendar,
  AlertTriangle,
  ExternalLink,
  Globe,
} from 'lucide-react';
import { Candle, CryptoNewsItem, ForexCalendarEvent, Mode } from '../../types/trading';
import {
  BotSubMode,
  ExternalPlatformConnectionConfig,
  ExternalTradeRecord,
} from '../../types/navigation';
import { Language } from '../../services/languageService';
import { sanitizeExternalHttpUrl } from '../../utils/safeUrl';
import {
  POCKET_OPTION_INSTRUMENTS,
  QUOTEX_INSTRUMENTS,
  roundAmount,
} from '../../services/externalPlatformService';
import { formatQuotexBinaryTelegramMessage } from '../../services/telegramService';
import { analyzeBinaryMarket } from '../../services/binarySignalEngine';
import { newsService } from '../../services/newsService';
import { BinaryCandleChart } from './BinaryCandleChart';

interface BinaryBotWorkspaceProps {
  platform: 'QUOTEX' | 'POCKET_OPTION';
  subMode: BotSubMode;
  onSelectSubMode: (sub: BotSubMode) => void;
  balances: Record<Mode, number>;
  configs: Record<Mode, ExternalPlatformConnectionConfig>;
  trades: ExternalTradeRecord[];
  language?: Language;
  onUpdateBalance: (mode: Mode, amount: number) => void;
  onUpdateConfig: (mode: Mode, patch: Partial<ExternalPlatformConnectionConfig>) => void;
  onOpenTrade: (trade: Omit<ExternalTradeRecord, 'id' | 'openedAt' | 'status' | 'pnl'>) => void;
  onSettleTrade: (tradeId: string, exitPrice: number) => void;
  onClearHistory: () => void;
  onSendTelegramSignal?: (subject: string, htmlMessage: string) => void;
  onNotify: (msg: string) => void;
}

const EXPIRY_OPTIONS = [
  { seconds: 60, label: '1 Min' },
  { seconds: 120, label: '2 Min' },
  { seconds: 180, label: '3 Min' },
  { seconds: 300, label: '5 Min' },
];

export const BinaryBotWorkspace: React.FC<BinaryBotWorkspaceProps> = ({
  platform,
  subMode,
  onSelectSubMode,
  balances,
  configs,
  trades,
  language = 'en',
  onUpdateBalance,
  onUpdateConfig,
  onOpenTrade,
  onSettleTrade,
  onClearHistory,
  onSendTelegramSignal,
  onNotify,
}) => {
  const isQuotex = platform === 'QUOTEX';
  const instruments = isQuotex ? QUOTEX_INSTRUMENTS : POCKET_OPTION_INSTRUMENTS;
  const activeMode: Mode = subMode === 'HISTORY' ? 'PAPER' : subMode;
  const currentConfig = configs[activeMode] || {};

  const [selectedSymbol, setSelectedSymbol] = useState(instruments[0].symbol);
  const [interval, setIntervalTf] = useState<'1m' | '5m'>('1m');
  const [stakeUsd, setStakeUsd] = useState<string>(
    String(currentConfig.defaultRiskUsd ?? (activeMode === 'PAPER' ? (isQuotex ? 25 : 20) : 0))
  );
  const [expirySeconds, setExpirySeconds] = useState<number>(
    Math.max(60, currentConfig.defaultExpirySeconds ?? 60)
  );
  const [candles, setCandles] = useState<Candle[]>([]);
  const [feedSource, setFeedSource] = useState<string>('CONNECTING...');
  const [isFetchingFeed, setIsFetchingFeed] = useState<boolean>(false);
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editingBal, setEditingBal] = useState(false);
  const [balInput, setBalInput] = useState('');
  const [historyModeFilter, setHistoryModeFilter] = useState<'ALL' | Mode>('ALL');
  const [fxCalendar, setFxCalendar] = useState<ForexCalendarEvent[]>([]);
  const [fxNews, setFxNews] = useState<CryptoNewsItem[]>([]);
  const [isLoadingMacro, setIsLoadingMacro] = useState<boolean>(false);
  const lastAutoSignalKeyRef = useRef<string>('');
  const lastAutoSignalTimeRef = useRef<number>(0);

  const loadMacroAndCalendar = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingMacro(true);
      try {
        const [calRes, fxRes] = await Promise.allSettled([
          newsService.fetchForexCalendar(forceRefresh, language),
          newsService.fetchLiveForexNews(forceRefresh, language),
        ]);
        if (calRes.status === 'fulfilled') setFxCalendar(calRes.value.events);
        if (fxRes.status === 'fulfilled') setFxNews(fxRes.value.items);
      } finally {
        setIsLoadingMacro(false);
      }
    },
    [language]
  );

  useEffect(() => {
    void loadMacroAndCalendar(false);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadMacroAndCalendar(false);
    }, 120_000);
    return () => clearInterval(timer);
  }, [loadMacroAndCalendar]);

  useEffect(() => {
    setSelectedSymbol(instruments[0].symbol);
    setCandles([]);
    setFeedSource('CONNECTING...');
  }, [platform]);

  useEffect(() => {
    const cfg = configs[activeMode] || {};
    setStakeUsd(String(cfg.defaultRiskUsd ?? (activeMode === 'PAPER' ? (isQuotex ? 25 : 20) : 0)));
    setExpirySeconds(Math.max(60, cfg.defaultExpirySeconds ?? 60));
  }, [activeMode, platform]);

  const instrument = useMemo(
    () => instruments.find((i) => i.symbol === selectedSymbol) || instruments[0],
    [instruments, selectedSymbol]
  );

  const decimals = instrument.pipSize < 0.001 ? 5 : instrument.pipSize < 0.05 ? 3 : 2;

  const platformTrades = useMemo(
    () => trades.filter((t) => t.platform === platform),
    [trades, platform]
  );

  const openTrades = useMemo(
    () =>
      platformTrades.filter(
        (t) => t.status === 'OPEN' && (subMode === 'HISTORY' || t.mode === activeMode)
      ),
    [platformTrades, subMode, activeMode]
  );

  const settledTrades = useMemo(
    () =>
      platformTrades.filter(
        (t) =>
          t.status === 'SETTLED' &&
          (historyModeFilter === 'ALL' || t.mode === historyModeFilter)
      ),
    [platformTrades, historyModeFilter]
  );

  const fetchLiveChartAndPrices = useCallback(async () => {
    setIsFetchingFeed(true);
    try {
      const klineRes = await fetch(
        `/api/market/binary-klines?symbol=${encodeURIComponent(instrument.symbol)}&interval=${interval}&limit=80`
      );
      if (klineRes.ok) {
        const json = await klineRes.json();
        if (json.success && Array.isArray(json.candles) && json.candles.length > 0) {
          setCandles(json.candles);
          setFeedSource(json.source || 'LIVE_FEED');
          if (Number.isFinite(json.livePrice) && json.livePrice > 0) {
            setLivePrices((prev) => ({
              ...prev,
              [instrument.symbol]: roundAmount(json.livePrice, decimals),
            }));
          }
        }
      }

      // Also refresh live prices for any other open binary contracts so settlement is always real
      const extraOpenPairs = Array.from(
        new Set(openTrades.map((t) => t.pair).filter((p) => p !== instrument.symbol))
      );
      if (extraOpenPairs.length > 0) {
        const pxRes = await fetch(
          `/api/market/binary-prices?symbols=${encodeURIComponent(extraOpenPairs.join(','))}`
        );
        if (pxRes.ok) {
          const pxJson = await pxRes.json();
          if (pxJson.success && pxJson.prices) {
            setLivePrices((prev) => {
              const next = { ...prev };
              for (const [sym, info] of Object.entries<any>(pxJson.prices)) {
                if (info && Number.isFinite(info.price) && info.price > 0) {
                  next[sym] = info.price;
                }
              }
              return next;
            });
          }
        }
      }
    } catch {
      setFeedSource('FEED_RETRYING');
    } finally {
      setIsFetchingFeed(false);
    }
  }, [instrument.symbol, interval, decimals, openTrades]);

  // Real-time 3s market kline & live tick polling (NO Math.random)
  useEffect(() => {
    void fetchLiveChartAndPrices();
    const feedTimer = setInterval(() => {
      void fetchLiveChartAndPrices();
    }, 3000);
    return () => clearInterval(feedTimer);
  }, [fetchLiveChartAndPrices]);

  // 1-second clock for countdown timers & real-price expiry settlement
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    openTrades.forEach((tr) => {
      if (!tr.expiresAt) return;
      if (nowMs >= new Date(tr.expiresAt).getTime()) {
        const realExitPx = livePrices[tr.pair];
        if (realExitPx && realExitPx > 0) {
          onSettleTrade(tr.id, realExitPx);
        }
      }
    });
  }, [nowMs, openTrades, livePrices, onSettleTrade]);

  const currentPrice =
    livePrices[instrument.symbol] ||
    candles[candles.length - 1]?.close ||
    0;

  const analysis = useMemo(() => analyzeBinaryMarket(candles), [candles]);

  const pairCurrencies = useMemo(
    () =>
      instrument.symbol
        .replace(/-OTC/i, '')
        .split('/')
        .map((c) => (c === 'XAU' || c === 'XAG' ? 'USD' : c.toUpperCase())),
    [instrument.symbol]
  );

  const activeRedFolderBlock = useMemo(
    () =>
      fxCalendar.filter(
        (ev) =>
          ev.isRedFolder &&
          ev.minutesUntil >= -10 &&
          ev.minutesUntil <= 15 &&
          pairCurrencies.includes(ev.country)
      ),
    [fxCalendar, pairCurrencies]
  );

  const isAutoSignalBlockedByNews = activeRedFolderBlock.length > 0;
  const isAutoSignalBlockedByVolatility = analysis.isExtremeVolatility;

  const dispatchSignalWebhookAndTelegram = useCallback(
    async (direction: 'CALL' | 'PUT', strikePrice: number, confidence: number, reasonSummary: string) => {
      const expLabel =
        EXPIRY_OPTIONS.find((e) => e.seconds === expirySeconds)?.label || `${expirySeconds}s`;

      if (onSendTelegramSignal) {
        const html = formatQuotexBinaryTelegramMessage({
          pair: `${isQuotex ? 'Quotex' : 'Pocket Option'} · ${instrument.symbol}`,
          direction,
          expiryTime: expLabel,
          entryPrice: strikePrice,
          confidenceScore: confidence,
          source: `AUVYQ Real TA (${feedSource}) · ${reasonSummary}`,
          language,
        });
        onSendTelegramSignal(
          `${isQuotex ? 'Quotex' : 'Pocket Option'} ${direction} ${instrument.symbol}`,
          html
        );
      }

      const webhook = (currentConfig.webhookUrl || '').trim();
      if (webhook && (webhook.startsWith('https://') || webhook.startsWith('http://'))) {
        try {
          await fetch(webhook, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform,
              mode: activeMode,
              pair: instrument.symbol,
              direction,
              strikePrice,
              expirySeconds,
              confidence,
              rsi14: analysis.rsi14,
              ema9: analysis.ema9,
              ema21: analysis.ema21,
              trend: analysis.trend,
              pattern: analysis.latestPattern?.name || null,
              source: feedSource,
              timestamp: new Date().toISOString(),
            }),
          });
        } catch {
          // ignore external CORS/webhook failure
        }
      }
    },
    [
      expirySeconds,
      onSendTelegramSignal,
      isQuotex,
      instrument.symbol,
      feedSource,
      language,
      currentConfig.webhookUrl,
      platform,
      activeMode,
      analysis.rsi14,
      analysis.ema9,
      analysis.ema21,
      analysis.trend,
      analysis.latestPattern,
    ]
  );

  const handleOpenBinaryOrder = useCallback(
    (direction: 'CALL' | 'PUT', isAuto = false) => {
      if (!currentPrice || currentPrice <= 0) {
        onNotify(
          language === 'ta'
            ? 'நேரடி சந்தை விலை ஏற்றப்படும் வரை சிறிது காத்திருக்கவும்.'
            : 'Waiting for live market price feed before placing trade.'
        );
        return;
      }

      const parsedStake = parseFloat(stakeUsd);
      if (!Number.isFinite(parsedStake) || parsedStake < 1) {
        onNotify(
          language === 'ta'
            ? 'சரியான Stake தொகையை (குறைந்தபட்சம் $1) உள்ளிடவும்.'
            : 'Enter a valid stake amount (minimum $1) before placing a trade.'
        );
        return;
      }
      const available = balances[activeMode] ?? 0;

      if ((activeMode === 'DEMO' || activeMode === 'LIVE') && !currentConfig.loginId?.trim()) {
        onNotify(
          `Enter your ${isQuotex ? 'Quotex' : 'Pocket Option'} ${activeMode} Account ID / SSID first.`
        );
        return;
      }

      if (parsedStake > available) {
        onNotify(`Insufficient ${activeMode} balance ($${available.toFixed(2)} available).`);
        return;
      }

      const expiresAt = new Date(Date.now() + expirySeconds * 1000).toISOString();
      const reasonSummary = (language === 'ta' ? analysis.reasonsTa : analysis.reasons)
        .slice(0, 2)
        .join(' + ');

      onOpenTrade({
        platform,
        mode: activeMode,
        pair: instrument.symbol,
        direction,
        amount: parsedStake,
        payoutPercent: instrument.payoutPercent,
        expirySeconds,
        entryPrice: currentPrice,
        currentPrice,
        expiresAt,
        strategyTag: isAuto ? 'BINARY_REAL_TA_AUTO' : 'BINARY_REAL_TA_MANUAL',
      });

      void dispatchSignalWebhookAndTelegram(direction, currentPrice, analysis.confidence || 85, reasonSummary);
    },
    [
      currentPrice,
      onNotify,
      language,
      stakeUsd,
      balances,
      activeMode,
      currentConfig.loginId,
      isQuotex,
      expirySeconds,
      analysis.reasonsTa,
      analysis.reasons,
      analysis.confidence,
      onOpenTrade,
      platform,
      instrument.symbol,
      instrument.payoutPercent,
      dispatchSignalWebhookAndTelegram,
    ]
  );

  // Real Technical Auto-Signal Execution Loop (only triggers on genuine confluence >= 72%, never during Red-Folder news or extreme candle spikes)
  useEffect(() => {
    if (!currentConfig.autoSignalEnabled || subMode === 'HISTORY') return;
    if (candles.length < 20 || currentPrice <= 0) return;
    if (isAutoSignalBlockedByNews || isAutoSignalBlockedByVolatility) return;
    if (analysis.verdict === 'WAIT' || analysis.confidence < 72) return;

    const lastCandleTs = candles[candles.length - 1]?.timestamp || 0;
    const signalKey = `${instrument.symbol}:${interval}:${lastCandleTs}:${analysis.verdict}`;
    const now = Date.now();
    if (
      lastAutoSignalKeyRef.current === signalKey ||
      now - lastAutoSignalTimeRef.current < Math.max(expirySeconds * 1000, 45_000)
    ) {
      return;
    }

    lastAutoSignalKeyRef.current = signalKey;
    lastAutoSignalTimeRef.current = now;
    handleOpenBinaryOrder(analysis.verdict, true);
  }, [
    currentConfig.autoSignalEnabled,
    subMode,
    candles,
    currentPrice,
    isAutoSignalBlockedByNews,
    isAutoSignalBlockedByVolatility,
    analysis.verdict,
    analysis.confidence,
    instrument.symbol,
    interval,
    expirySeconds,
    handleOpenBinaryOrder,
  ]);

  const titleName = isQuotex ? 'Quotex Binary Bot' : 'Pocket Option Binary Bot';
  const accentText = isQuotex ? 'text-cyan-400' : 'text-violet-400';
  const borderHighlight = isQuotex ? 'border-cyan-500/50' : 'border-violet-500/50';

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className={`text-xs font-mono font-bold uppercase tracking-wider ${accentText}`}>
            {isQuotex
              ? 'QUOTEX REAL MARKET TA & SIGNAL ENGINE'
              : 'POCKET OPTION REAL MARKET TA & SIGNAL ENGINE'}
          </span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            {isQuotex ? (
              <Zap className="w-6 h-6 text-cyan-400" />
            ) : (
              <Target className="w-6 h-6 text-violet-400" />
            )}
            <span>
              {titleName} ({subMode})
            </span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {language === 'ta'
              ? `நேரடி சந்தை விலை (${feedSource}) · Candlestick Pattern · EMA 9/21 · Trend · RSI(14) · Telegram Alert.`
              : `Live market candles (${feedSource}) · Candlestick Patterns · EMA 9/21 · Trend · RSI(14) · Telegram Bridge.`}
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
                  ? `bg-slate-800 text-white border ${borderHighlight}`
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
          {/* Account Balance & Session Config */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-400">
                  {isQuotex ? 'Quotex' : 'Pocket Option'} {activeMode} Balance
                </span>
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
                    className="w-full bg-slate-950 border border-cyan-500 rounded px-2 py-1 text-sm font-mono text-white"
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
                <div className={`text-2xl font-extrabold font-mono tabular-nums ${accentText}`}>
                  $
                  {(balances[activeMode] ?? 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              )}
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Active Contracts: {openTrades.length} · Payout: {instrument.payoutPercent}%
              </span>
            </div>

            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-slate-300">
                  {isQuotex ? 'Quotex' : 'Pocket Option'} {activeMode} Session &amp; Telegram/Webhook Bridge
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
                  {currentConfig.autoSignalEnabled ? (
                    <Square className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  <span>Auto-Signal: {currentConfig.autoSignalEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={currentConfig.loginId || ''}
                  onChange={(e) => onUpdateConfig(activeMode, { loginId: e.target.value })}
                  placeholder={`${isQuotex ? 'Quotex' : 'Pocket Option'} ${activeMode} Account ID / Email`}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <input
                  type="text"
                  value={currentConfig.webhookUrl || ''}
                  onChange={(e) => onUpdateConfig(activeMode, { webhookUrl: e.target.value })}
                  placeholder="Optional Signal Webhook Relay URL (https://...)"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <p className="text-[11px] font-mono text-slate-400">
                {language === 'ta'
                  ? 'குறிப்பு: Quotex / Pocket Option நேரடி Broker API வழங்குவதில்லை. AUVYQ உண்மையான சந்தை Candlestick (FX/Gold/Crypto) தரவை ஆய்வு செய்து Telegram & Webhook வழியாக சிக்னல் அனுப்பும் மற்றும் உண்மையான விலையில் settle செய்யும்.'
                  : 'Quotex & Pocket Option do not provide public execution APIs. AUVYQ analyzes real-time FX/Gold/Crypto candles, pushes signals to Telegram & Webhook, and settles tracked trades at real market prices.'}
              </p>
            </div>
          </div>

          {/* Live D3 Candlestick + Moving Averages + Trendline + RSI + Vertical Line Chart */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-white">
                  {language === 'ta'
                    ? 'நேரடி Candlestick, EMA 9/21, Trend & RSI(14) வரைபடம்'
                    : 'Live Price Action Chart · Candlesticks, EMA 9/21, Trend & RSI(14)'}
                </h2>
                <div className="inline-flex bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px] font-mono">
                  {(['1m', '5m'] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setIntervalTf(tf)}
                      className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                        interval === tf
                          ? 'bg-cyan-500/20 text-cyan-300 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void fetchLiveChartAndPrices()}
                disabled={isFetchingFeed}
                className="px-3 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-mono rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetchingFeed ? 'animate-spin' : ''}`} />
                <span>Sync Live Candles</span>
              </button>
            </div>

            <BinaryCandleChart
              symbol={instrument.symbol}
              candles={candles}
              analysis={analysis}
              openTrades={openTrades.filter((t) => t.pair === instrument.symbol)}
              decimals={decimals}
              dataSource={feedSource}
              interval={interval}
            />
          </div>

          {/* Real AI Signal Panel & Active Countdown Positions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>Real Technical Signal Bot</span>
                </h2>
                <span className="text-xs font-mono text-emerald-400 tabular-nums">
                  {instrument.payoutPercent}% Payout
                </span>
              </div>

              {/* Real Multi-Indicator Signal Card */}
              <div
                className={`p-3.5 bg-slate-950 rounded-xl space-y-2.5 border ${
                  analysis.verdict === 'CALL'
                    ? 'border-emerald-500/40'
                    : analysis.verdict === 'PUT'
                    ? 'border-rose-500/40'
                    : 'border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-400">Signal Verdict:</span>
                  <span
                    className={`font-extrabold px-2 py-0.5 rounded ${
                      analysis.verdict === 'CALL'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : analysis.verdict === 'PUT'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {analysis.verdict} ({analysis.confidence}%)
                  </span>
                </div>

                {/* 4-Factor Real Metrics Grid */}
                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                  <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-slate-500 block">Trend</span>
                    <span
                      className={
                        analysis.trend === 'UPTREND'
                          ? 'text-emerald-400 font-bold'
                          : analysis.trend === 'DOWNTREND'
                          ? 'text-rose-400 font-bold'
                          : 'text-slate-300'
                      }
                    >
                      {analysis.trend === 'UPTREND'
                        ? '📈 UPTREND'
                        : analysis.trend === 'DOWNTREND'
                        ? '📉 DOWNTREND'
                        : '↔️ SIDEWAYS'}
                    </span>
                  </div>
                  <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-slate-500 block">RSI (14)</span>
                    <span className="text-violet-300 font-bold">{analysis.rsi14.toFixed(1)}</span>
                  </div>
                  <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-slate-500 block">EMA 9 / 21</span>
                    <span
                      className={
                        analysis.emaAlignment === 'BULLISH'
                          ? 'text-emerald-400 font-bold'
                          : analysis.emaAlignment === 'BEARISH'
                          ? 'text-rose-400 font-bold'
                          : 'text-slate-300'
                      }
                    >
                      {analysis.emaAlignment}
                    </span>
                  </div>
                  <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-slate-500 block">Candle Pattern</span>
                    <span className="text-cyan-300 font-bold truncate block">
                      {analysis.latestPattern ? analysis.latestPattern.shortTag : 'NONE'}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] font-mono text-slate-300 leading-snug">
                  {(language === 'ta' ? analysis.reasonsTa : analysis.reasons).slice(0, 3).join(' · ')}
                </p>

                {(isAutoSignalBlockedByNews || isAutoSignalBlockedByVolatility) && (
                  <div className="p-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-[11px] font-mono text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>
                      {isAutoSignalBlockedByNews
                        ? language === 'ta'
                          ? '🛡️ Red-Folder செய்தி பாதுகாப்பு: Auto-Signal தற்காலிக நிறுத்தம் (-10m..+15m)'
                          : '🛡️ Red-Folder News Shield: Auto-Signal paused (-10m..+15m window)'
                        : language === 'ta'
                        ? `🛡️ திடீர் அசாதாரண ஏற்ற-இறக்கம் (${analysis.volatilityRatio}x): Auto-Signal நிறுத்தம்`
                        : `🛡️ Extreme Candle Spike (${analysis.volatilityRatio}x): Auto-Signal paused`}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {analysis.verdict !== 'WAIT' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenBinaryOrder(analysis.verdict as 'CALL' | 'PUT', false)}
                      className={`w-full py-2 font-bold text-xs font-mono rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow ${
                        analysis.verdict === 'CALL'
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-rose-500 hover:bg-rose-400 text-white'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Execute Real {analysis.verdict} Signal</span>
                    </button>
                  ) : (
                    <div className="w-full py-2 px-3 bg-slate-900 border border-slate-800 text-slate-400 text-[11px] font-mono text-center rounded-lg">
                      {language === 'ta'
                        ? 'தெளிவான Trend/RSI சிக்னல் வரும் வரை காத்திருக்கிறது...'
                        : 'Waiting for clear EMA / RSI / Candle confluence...'}
                    </div>
                  )}

                  {analysis.verdict !== 'WAIT' && currentPrice > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const reasonSummary = (language === 'ta' ? analysis.reasonsTa : analysis.reasons)
                          .slice(0, 2)
                          .join(' + ');
                        void dispatchSignalWebhookAndTelegram(
                          analysis.verdict as 'CALL' | 'PUT',
                          currentPrice,
                          analysis.confidence,
                          reasonSummary
                        );
                        onNotify(`Sent ${analysis.verdict} signal for ${instrument.symbol} to Telegram.`);
                      }}
                      className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 text-[11px] font-mono font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3 h-3" />
                      <span>Push {analysis.verdict} Alert to Telegram Only</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">Asset Pair</label>
                  <select
                    value={selectedSymbol}
                    onChange={(e) => setSelectedSymbol(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                  >
                    {instruments.map((q) => (
                      <option key={q.symbol} value={q.symbol}>
                        {q.symbol} ({q.payoutPercent}%)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">
                      Stake (USD)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={stakeUsd}
                      onChange={(e) => setStakeUsd(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">
                      Expiry Time
                    </label>
                    <select
                      value={expirySeconds}
                      onChange={(e) => setExpirySeconds(Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white"
                    >
                      {EXPIRY_OPTIONS.map((exp) => (
                        <option key={exp.seconds} value={exp.seconds}>
                          {exp.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-400">Real Market Strike</span>
                  <span className="font-bold text-white">
                    {currentPrice > 0 ? currentPrice.toFixed(decimals) : 'Syncing...'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenBinaryOrder('CALL', false)}
                    className="py-3 px-3 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ArrowUp className="w-4 h-4" />
                    <span>CALL (HIGHER)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenBinaryOrder('PUT', false)}
                    className="py-3 px-3 bg-red-600 hover:bg-red-500 text-white font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ArrowDown className="w-4 h-4" />
                    <span>PUT (LOWER)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Active Binary Options */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-white">
                  Active Binary Trades ({openTrades.length})
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  Settles at real market price on expiry
                </span>
              </div>

              {openTrades.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs font-mono text-slate-500">
                  <p>No active binary trades in {activeMode} mode.</p>
                  <p className="mt-1">
                    Wait for a real TA signal (CALL/PUT) or trigger an order manually.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3">Pair</th>
                        <th className="py-2 px-3">Signal</th>
                        <th className="py-2 px-3 text-right">Stake</th>
                        <th className="py-2 px-3 text-right">Strike</th>
                        <th className="py-2 px-3 text-right">Live Price</th>
                        <th className="py-2 pl-3 text-right">Timer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 tabular-nums">
                      {openTrades.map((tr) => {
                        const livePx = livePrices[tr.pair] || tr.entryPrice;
                        const remainingSec = tr.expiresAt
                          ? Math.max(0, Math.ceil((new Date(tr.expiresAt).getTime() - nowMs) / 1000))
                          : 0;
                        const winningNow =
                          tr.direction === 'CALL'
                            ? livePx > tr.entryPrice
                            : livePx < tr.entryPrice;

                        return (
                          <tr key={tr.id} className="hover:bg-slate-800/30">
                            <td className="py-2.5 pr-3 font-bold text-white">{tr.pair}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={
                                  tr.direction === 'CALL' ? 'text-emerald-400' : 'text-red-400'
                                }
                              >
                                {tr.direction}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-200">
                              ${tr.amount.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-400">
                              {tr.entryPrice}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-bold ${
                                winningNow ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {livePx}
                            </td>
                            <td className="py-2.5 pl-3 text-right text-cyan-300 flex items-center justify-end gap-1">
                              <Clock className="w-3 h-3" /> {remainingSec}s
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

          {/* Forex Factory Red-Folder Alert + Investing.com / ForexLive / ActionForex Wire */}
          {(() => {
            const pairCurrencies = instrument.symbol
              .replace(/-OTC/i, '')
              .split('/')
              .map((c) => (c === 'XAU' || c === 'XAG' ? 'USD' : c.toUpperCase()));
            const urgentRedFolder = fxCalendar.filter(
              (ev) =>
                ev.isRedFolder &&
                ev.minutesUntil >= -20 &&
                ev.minutesUntil <= 45 &&
                pairCurrencies.includes(ev.country)
            );
            const upcomingRedFolder = fxCalendar
              .filter((ev) => ev.isRedFolder && ev.minutesUntil >= -15)
              .slice(0, 5);
            const relevantFxNews = fxNews
              .filter((n) =>
                n.relatedSymbols.some((s) =>
                  pairCurrencies.some((c) => s.toUpperCase().includes(c))
                )
              )
              .slice(0, 4);
            const displayFxNews = relevantFxNews.length > 0 ? relevantFxNews : fxNews.slice(0, 4);

            return (
              <div className="space-y-4">
                {urgentRedFolder.length > 0 && (
                  <div className="bg-rose-950/40 border border-rose-500/60 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="text-xs font-mono">
                        <span className="font-bold text-rose-300 uppercase">
                          {language === 'ta'
                            ? `🔴 Forex Factory சிவப்பு கோப்பு எச்சரிக்கை (${instrument.symbol})`
                            : `🔴 RED FOLDER NEWS ALERT (${instrument.symbol})`}
                        </span>
                        <p className="text-slate-200 mt-0.5">
                          {urgentRedFolder
                            .map((ev) => {
                              const t =
                                language === 'ta' && ev.titleTa
                                  ? ev.titleTa
                                  : language === 'si' && ev.titleSi
                                  ? ev.titleSi
                                  : ev.title;
                              const when =
                                ev.minutesUntil <= 0
                                  ? language === 'ta'
                                    ? 'இப்போது'
                                    : 'LIVE NOW'
                                  : `${ev.minutesUntil}m`;
                              return `${ev.country}: ${t} (${when})`;
                            })
                            .join(' · ')}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-rose-300 shrink-0">
                      {language === 'ta'
                        ? 'அதிக விலை ஏற்ற இறக்கம் — கவனமாக வர்த்தகம் செய்யவும்'
                        : 'High Volatility Window'}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Forex Factory Red Folder Calendar */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2 font-mono">
                        <Calendar className="w-4 h-4 text-rose-400" />
                        <span>
                          {language === 'ta'
                            ? 'Forex Factory சிவப்பு கோப்பு (Red Folder) அட்டவணை'
                            : 'Forex Factory Red-Folder Calendar'}
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => void loadMacroAndCalendar(true)}
                        disabled={isLoadingMacro}
                        className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingMacro ? 'animate-spin' : ''}`} />
                        <span>Sync</span>
                      </button>
                    </div>

                    {upcomingRedFolder.length === 0 ? (
                      <p className="text-xs font-mono text-slate-500 py-4 text-center">
                        {isLoadingMacro
                          ? 'Loading Forex Factory calendar...'
                          : language === 'ta'
                          ? 'இந்த வாரத்திற்கான முக்கிய Red Folder நிகழ்வுகள் முடிந்துவிட்டன.'
                          : 'No remaining high-impact Red Folder events scheduled this week.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {upcomingRedFolder.map((ev) => {
                          const evTitle =
                            language === 'ta' && ev.titleTa
                              ? ev.titleTa
                              : language === 'si' && ev.titleSi
                              ? ev.titleSi
                              : ev.title;
                          return (
                            <div
                              key={ev.id}
                              className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-lg flex items-center justify-between gap-2 text-xs font-mono"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                                    🔴 {ev.country}
                                  </span>
                                  <span className="text-slate-400 text-[11px] tabular-nums">
                                    {new Date(ev.timestamp).toLocaleString(undefined, {
                                      weekday: 'short',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                  <span className="text-emerald-400 text-[11px] tabular-nums">
                                    {ev.minutesUntil <= 0
                                      ? 'LIVE'
                                      : ev.minutesUntil < 60
                                      ? `In ${ev.minutesUntil}m`
                                      : `In ${Math.floor(ev.minutesUntil / 60)}h`}
                                  </span>
                                </div>
                                <p className="text-slate-100 font-semibold mt-1 truncate">
                                  {evTitle}
                                </p>
                              </div>
                              <div className="text-right text-[10px] text-slate-400 tabular-nums shrink-0">
                                <div>Fcst: {ev.forecast}</div>
                                <div>Prev: {ev.previous}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Investing.com / ForexLive / ActionForex Live Pair & Gold Headlines */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2 font-mono">
                        <Globe className="w-4 h-4 text-cyan-400" />
                        <span>
                          {language === 'ta'
                            ? 'Investing.com · Forex & Gold நேரடிச் செய்திகள்'
                            : 'Investing.com · ForexLive · ActionForex Wire'}
                        </span>
                      </h3>
                      <span className="text-[10px] font-mono text-slate-400">
                        {instrument.symbol}
                      </span>
                    </div>

                    {displayFxNews.length === 0 ? (
                      <p className="text-xs font-mono text-slate-500 py-4 text-center">
                        {isLoadingMacro
                          ? 'Fetching live Forex & Gold headlines...'
                          : 'Tap Sync to fetch Investing.com & ForexLive headlines.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {displayFxNews.map((item) => {
                          const loc = newsService.getLocalizedNews(item, language);
                          const safeItemUrl = sanitizeExternalHttpUrl(item.url);
                          return (
                            <a
                              key={item.id}
                              href={safeItemUrl || '#'}
                              target={safeItemUrl ? '_blank' : undefined}
                              rel={safeItemUrl ? 'noopener noreferrer' : undefined}
                              onClick={!safeItemUrl ? (e) => e.preventDefault() : undefined}
                              className="block p-2.5 bg-slate-950/80 hover:bg-slate-800/70 border border-slate-800 hover:border-slate-700 rounded-lg transition-colors group"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={
                                      item.sentiment === 'BULLISH'
                                        ? 'text-emerald-400 font-bold'
                                        : item.sentiment === 'BEARISH'
                                        ? 'text-rose-400 font-bold'
                                        : 'text-amber-400 font-bold'
                                    }
                                  >
                                    {item.sentiment}
                                  </span>
                                  <span className="text-cyan-400">{item.source}</span>
                                  <span className="text-slate-500">· {item.timestamp}</span>
                                </div>
                                <ExternalLink className="w-3 h-3 text-slate-500 group-hover:text-cyan-300 shrink-0" />
                              </div>
                              <p className="text-xs font-semibold text-slate-100 group-hover:text-cyan-200 mt-1 line-clamp-2 leading-snug">
                                {loc.title}
                              </p>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      ) : (
        /* Binary History Sub-View */
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-white">
              {isQuotex ? 'Quotex' : 'Pocket Option'} Trade History ({settledTrades.length})
            </h2>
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
                  <Trash2 className="w-3.5 h-3.5" /> Clear History
                </button>
              )}
            </div>
          </div>

          {settledTrades.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-slate-500">
              No settled binary trades recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 px-3">Mode</th>
                    <th className="py-2 px-3">Pair</th>
                    <th className="py-2 px-3">Signal</th>
                    <th className="py-2 px-3 text-right">Stake</th>
                    <th className="py-2 px-3 text-right">Strike → Close</th>
                    <th className="py-2 pl-3 text-right">Result / PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {settledTrades.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3 text-slate-400">
                        {new Date(tr.closedAt || tr.openedAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-3 text-cyan-300">{tr.mode}</td>
                      <td className="py-2.5 px-3 font-bold text-white">{tr.pair}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={
                            tr.direction === 'CALL' ? 'text-emerald-400' : 'text-red-400'
                          }
                        >
                          {tr.direction}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        ${tr.amount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-400">
                        {tr.entryPrice} → {tr.exitPrice}
                      </td>
                      <td
                        className={`py-2.5 pl-3 text-right font-bold ${
                          tr.pnl > 0
                            ? 'text-emerald-400'
                            : tr.pnl < 0
                            ? 'text-red-400'
                            : 'text-slate-300'
                        }`}
                      >
                        {tr.outcome} ({tr.pnl >= 0 ? '+' : '-'}${Math.abs(tr.pnl).toFixed(2)})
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
