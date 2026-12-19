import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LineChart,
  Play,
  Square,
  TrendingUp,
  TrendingDown,
  Server,
  History,
  Pencil,
  Check,
  X,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Link2,
  Unplug,
  Calendar,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import { Candle, ForexCalendarEvent, Mode } from '../../types/trading';
import {
  BotSubMode,
  ExternalPlatformConnectionConfig,
  ExternalTradeRecord,
  Mt5BridgeType,
} from '../../types/navigation';
import { Language } from '../../services/languageService';
import {
  MT5_INSTRUMENTS,
  calculateMt5FloatingPnl,
  roundAmount,
} from '../../services/externalPlatformService';
import { analyzeBinaryMarket } from '../../services/binarySignalEngine';
import { BinaryCandleChart } from './BinaryCandleChart';
import { ALLOWED_METAAPI_REGIONS } from '../../services/mt5BrokerService';
import {
  Mt5BrokerModeStatus,
  closeMt5BrokerOrder,
  connectMt5Bridge,
  disconnectMt5Bridge,
  executeMt5BrokerOrder,
  fetchMt5BridgeStatus,
  syncMt5Account,
} from '../../services/mt5BridgeClient';
import { newsService } from '../../services/newsService';
import { formatChartTimestamp } from '../../services/dateTimeService';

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
  const isTa = language === 'ta';
  const activeMode: Mode = subMode === 'HISTORY' ? 'PAPER' : subMode;
  const currentConfig = configs[activeMode] || {};

  const [selectedSymbol, setSelectedSymbol] = useState(MT5_INSTRUMENTS[0].symbol);
  const [timeframe, setTimeframe] = useState<'1m' | '5m' | '15m'>('5m');
  const [lotSize, setLotSize] = useState<string>(
    String(currentConfig.defaultLotSize ?? (activeMode === 'PAPER' ? 0.1 : 0))
  );
  const [marginUsd, setMarginUsd] = useState<string>(
    String(currentConfig.defaultRiskUsd ?? (activeMode === 'PAPER' ? 100 : 0))
  );
  const [stopLossPips, setStopLossPips] = useState<string>('25');
  const [takeProfitPips, setTakeProfitPips] = useState<string>('55');
  const [leverage, setLeverage] = useState<string>('100');

  // Real-time live market feed state
  const [candles, setCandles] = useState<Candle[]>([]);
  const [feedSource, setFeedSource] = useState<string>('CONNECTING...');
  const [isFetchingFeed, setIsFetchingFeed] = useState<boolean>(false);
  const [livePrices, setLivePrices] = useState<Record<string, number>>(() =>
    Object.fromEntries(MT5_INSTRUMENTS.map((q) => [q.symbol, q.basePrice]))
  );
  const [fxCalendar, setFxCalendar] = useState<ForexCalendarEvent[]>([]);

  // Broker Bridge State (Server-side Encrypted Vault for DEMO / LIVE)
  const [bridgeStatuses, setBridgeStatuses] = useState<
    Partial<Record<'DEMO' | 'LIVE', Mt5BrokerModeStatus>>
  >({});
  const [serverDefaultTokenConfigured, setServerDefaultTokenConfigured] = useState(false);
  const [bridgeType, setBridgeType] = useState<Mt5BridgeType>(
    currentConfig.bridgeType || 'METAAPI'
  );
  const [metaApiRegion, setMetaApiRegion] = useState<string>(
    currentConfig.metaApiRegion || 'singapore'
  );
  const [metaApiAccountId, setMetaApiAccountId] = useState<string>(
    currentConfig.metaApiAccountId || ''
  );
  const [metaApiTokenInput, setMetaApiTokenInput] = useState<string>('');
  const [webhookSecretInput, setWebhookSecretInput] = useState<string>('');
  const [symbolSuffix, setSymbolSuffix] = useState<string>(currentConfig.symbolSuffix || '');
  const [isConnectingBridge, setIsConnectingBridge] = useState<boolean>(false);
  const [isSyncingBridge, setIsSyncingBridge] = useState<boolean>(false);
  const [isExecutingOrder, setIsExecutingOrder] = useState<boolean>(false);
  const [closingTradeId, setClosingTradeId] = useState<string | null>(null);

  const [editingBal, setEditingBal] = useState(false);
  const [balInput, setBalInput] = useState('');
  const [historyModeFilter, setHistoryModeFilter] = useState<'ALL' | Mode>('ALL');

  const lastAutoEaBarRef = useRef<number>(0);
  const lastAutoEaAtRef = useRef<number>(0);

  const instrument = useMemo(
    () => MT5_INSTRUMENTS.find((i) => i.symbol === selectedSymbol) || MT5_INSTRUMENTS[0],
    [selectedSymbol]
  );
  const decimals = instrument.pipSize < 0.001 ? 5 : instrument.pipSize < 0.05 ? 3 : 2;
  const currentPrice = livePrices[instrument.symbol] || instrument.basePrice;

  const activeBridgeStatus =
    activeMode === 'DEMO' || activeMode === 'LIVE' ? bridgeStatuses[activeMode] : undefined;
  const isBrokerConnected = Boolean(activeBridgeStatus?.connected);

  // Sync local form state when switching between PAPER / DEMO / LIVE
  useEffect(() => {
    const cfg = configs[activeMode] || {};
    setBridgeType(activeBridgeStatus?.bridgeType || cfg.bridgeType || 'METAAPI');
    setMetaApiRegion(activeBridgeStatus?.region || cfg.metaApiRegion || 'singapore');
    setMetaApiAccountId(activeBridgeStatus?.accountId || cfg.metaApiAccountId || '');
    setSymbolSuffix(activeBridgeStatus?.symbolSuffix ?? cfg.symbolSuffix ?? '');
    setLotSize(String(cfg.defaultLotSize ?? (activeMode === 'PAPER' ? 0.1 : 0)));
    setMarginUsd(String(cfg.defaultRiskUsd ?? (activeMode === 'PAPER' ? 100 : 0)));
    setMetaApiTokenInput('');
    setWebhookSecretInput('');
  }, [activeMode, activeBridgeStatus?.accountId, activeBridgeStatus?.bridgeType, activeBridgeStatus?.region]);

  // Load saved server MT5 bridge status (masked, zero raw secrets)
  const refreshBridgeStatus = useCallback(async () => {
    const res = await fetchMt5BridgeStatus();
    if (res.success) {
      setServerDefaultTokenConfigured(Boolean(res.serverDefaultTokenConfigured));
      setBridgeStatuses({
        ...(res.demo ? { DEMO: res.demo } : {}),
        ...(res.live ? { LIVE: res.live } : {}),
      });
      if (
        res.demo?.connected &&
        typeof res.demo.balance === 'number' &&
        Math.abs((balances.DEMO ?? 0) - res.demo.balance) > 0.01
      ) {
        onUpdateBalance('DEMO', res.demo.balance);
      }
      if (
        res.live?.connected &&
        typeof res.live.balance === 'number' &&
        Math.abs((balances.LIVE ?? 0) - res.live.balance) > 0.01
      ) {
        onUpdateBalance('LIVE', res.live.balance);
      }
    }
  }, [onUpdateBalance]);

  useEffect(() => {
    void refreshBridgeStatus();
  }, []);

  // Load real live Forex / Gold / Index candles and quotes
  const fetchLiveMarket = useCallback(async () => {
    setIsFetchingFeed(true);
    try {
      const symbolsList = MT5_INSTRUMENTS.map((i) => i.symbol).join(',');
      const [klineRes, pricesRes] = await Promise.allSettled([
        fetch(
          `/api/market/binary-klines?symbol=${encodeURIComponent(instrument.symbol)}&interval=${timeframe}&limit=80`
        ),
        fetch(`/api/market/binary-prices?symbols=${encodeURIComponent(symbolsList)}`),
      ]);

      if (klineRes.status === 'fulfilled' && klineRes.value.ok) {
        const json = await klineRes.value.json();
        if (json?.success && Array.isArray(json.candles) && json.candles.length > 0) {
          setCandles(json.candles);
          setFeedSource(json.source || 'LIVE_FX');
          if (Number.isFinite(json.livePrice) && json.livePrice > 0) {
            setLivePrices((prev) => ({
              ...prev,
              [instrument.symbol]: Number(json.livePrice),
            }));
          }
        }
      }

      if (pricesRes.status === 'fulfilled' && pricesRes.value.ok) {
        const pJson = await pricesRes.value.json();
        if (pJson?.success && pJson.prices && typeof pJson.prices === 'object') {
          setLivePrices((prev) => {
            const next = { ...prev };
            for (const [sym, info] of Object.entries<any>(pJson.prices)) {
              if (info && Number.isFinite(info.price) && info.price > 0) {
                next[sym] = Number(info.price);
              }
            }
            return next;
          });
        }
      }
    } finally {
      setIsFetchingFeed(false);
    }
  }, [instrument.symbol, timeframe]);

  useEffect(() => {
    void fetchLiveMarket();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchLiveMarket();
    }, 6000);
    return () => clearInterval(timer);
  }, [fetchLiveMarket]);

  useEffect(() => {
    void newsService
      .fetchForexCalendar(false, language)
      .then((res) => setFxCalendar(res.events.slice(0, 6)))
      .catch(() => {});
  }, [language]);

  const analysis = useMemo(() => analyzeBinaryMarket(candles), [candles]);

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

  // Auto-settle SL/TP hits for PAPER trades using live quotes
  // (DEMO/LIVE real broker positions manage SL/TP natively on MT5 terminal; local close handles manual Close)
  useEffect(() => {
    if (activeMode !== 'PAPER') return;
    openTrades.forEach((tr) => {
      if (tr.mode !== 'PAPER') return;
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
  }, [activeMode, livePrices, openTrades, onCloseTrade]);

  const executeOrder = useCallback(
    async (direction: 'BUY' | 'SELL', sourceTag?: string) => {
      const rawLots = parseFloat(lotSize);
      const rawMargin = parseFloat(marginUsd);
      if (!Number.isFinite(rawLots) || rawLots < 0.01) {
        onNotify(
          isTa
            ? 'சரியான Lot Size (குறைந்தபட்சம் 0.01) உள்ளிடவும்.'
            : 'Enter a valid Lot Size (minimum 0.01) before placing an order.'
        );
        return;
      }
      if (!Number.isFinite(rawMargin) || rawMargin <= 0) {
        onNotify(
          isTa
            ? 'சரியான Margin தொகையை (> $0) உள்ளிடவும்.'
            : 'Enter a valid Margin amount (> $0) before placing an order.'
        );
        return;
      }
      const parsedLots = Math.min(100, rawLots);
      const parsedMargin = rawMargin;
      const slDist = (parseFloat(stopLossPips) || 25) * instrument.pipSize;
      const tpDist = (parseFloat(takeProfitPips) || 55) * instrument.pipSize;

      if (activeMode === 'DEMO' || activeMode === 'LIVE') {
        if (!isBrokerConnected) {
          onNotify(
            isTa
              ? `முதலில் MT5 ${activeMode} Broker Bridge-ஐ (MetaApi அல்லது EA Webhook) இணைக்கவும்.`
              : `Connect your MT5 ${activeMode} Broker Bridge (MetaApi or EA Webhook) first before executing real orders.`
          );
          return;
        }
      } else {
        const available = balances.PAPER ?? 0;
        if (parsedMargin > available) {
          onNotify(`Insufficient MT5 PAPER margin ($${available.toFixed(2)} available).`);
          return;
        }
      }

      const slPrice =
        direction === 'BUY'
          ? roundAmount(currentPrice - slDist, decimals)
          : roundAmount(currentPrice + slDist, decimals);
      const tpPrice =
        direction === 'BUY'
          ? roundAmount(currentPrice + tpDist, decimals)
          : roundAmount(currentPrice - tpDist, decimals);

      let remotePositionId: string | undefined;
      let executionVenue: string = 'AUVYQ_PAPER_FX';

      if (activeMode === 'DEMO' || activeMode === 'LIVE') {
        setIsExecutingOrder(true);
        try {
          const brokerRes = await executeMt5BrokerOrder({
            mode: activeMode,
            symbol: instrument.symbol,
            direction,
            lotSize: parsedLots,
            stopLoss: slPrice,
            takeProfit: tpPrice,
          });
          if (!brokerRes.success) {
            onNotify(`MT5 ${activeMode} order rejected: ${brokerRes.error || 'Broker error'}`);
            return;
          }
          remotePositionId = brokerRes.remotePositionId || undefined;
          executionVenue = brokerRes.executionVenue || 'METAAPI_MT5';
          if (typeof brokerRes.balance === 'number') {
            onUpdateBalance(activeMode, brokerRes.balance);
          }
        } finally {
          setIsExecutingOrder(false);
        }
      }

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
        strategyTag: sourceTag || (currentConfig.autoSignalEnabled ? 'MT5_AUTO_EA' : 'MT5_MANUAL'),
        remotePositionId,
        executionVenue,
      });

      if (onSendTelegramSignal) {
        onSendTelegramSignal(
          `MT5 ${direction} ${instrument.symbol}`,
          [
            `📊 <b>MT5 ${activeMode} ORDER (${executionVenue})</b>`,
            `• <b>Pair:</b> ${instrument.symbol}`,
            `• <b>Action:</b> ${direction} (${parsedLots} lots @ 1:${leverage})`,
            `• <b>Entry:</b> ${currentPrice}`,
            `• <b>SL / TP:</b> ${slPrice} / ${tpPrice}`,
          ].join('\n')
        );
      }
    },
    [
      activeMode,
      balances.PAPER,
      currentConfig.autoSignalEnabled,
      currentPrice,
      decimals,
      instrument.pipSize,
      instrument.symbol,
      isBrokerConnected,
      isTa,
      leverage,
      lotSize,
      marginUsd,
      onNotify,
      onOpenTrade,
      onSendTelegramSignal,
      onUpdateBalance,
      stopLossPips,
      takeProfitPips,
    ]
  );

  // Auto-EA Live Technical Signal Execution Loop
  useEffect(() => {
    if (subMode === 'HISTORY' || !currentConfig.autoSignalEnabled) return;
    if (candles.length < 25 || isExecutingOrder) return;
    if ((activeMode === 'DEMO' || activeMode === 'LIVE') && !isBrokerConnected) return;
    if (openTrades.length >= 3) return;
    if (analysis.verdict === 'WAIT' || analysis.confidence < 72 || analysis.isExtremeVolatility) return;

    const latestBarTs = candles[candles.length - 1]?.timestamp || 0;
    const now = Date.now();
    if (latestBarTs === lastAutoEaBarRef.current) return;
    if (now - lastAutoEaAtRef.current < 180_000) return;

    const dir: 'BUY' | 'SELL' = analysis.verdict === 'CALL' ? 'BUY' : 'SELL';
    lastAutoEaBarRef.current = latestBarTs;
    lastAutoEaAtRef.current = now;
    void executeOrder(dir, `MT5_AUTO_EA_${analysis.confidence}%`);
  }, [
    activeMode,
    analysis.confidence,
    analysis.isExtremeVolatility,
    analysis.verdict,
    candles,
    currentConfig.autoSignalEnabled,
    executeOrder,
    isBrokerConnected,
    isExecutingOrder,
    openTrades.length,
    subMode,
  ]);

  const handleConnectBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeMode !== 'DEMO' && activeMode !== 'LIVE') return;
    setIsConnectingBridge(true);
    try {
      const res = await connectMt5Bridge({
        mode: activeMode,
        bridgeType,
        region: metaApiRegion,
        accountId: metaApiAccountId,
        metaApiToken: metaApiTokenInput || undefined,
        webhookUrl: currentConfig.webhookUrl,
        webhookSecret: webhookSecretInput || undefined,
        serverName: currentConfig.serverName,
        loginId: currentConfig.loginId,
        symbolSuffix,
      });
      if (!res.success || !res.status) {
        onNotify(`❌ ${res.error || 'MT5 connection failed.'}`);
        return;
      }
      setBridgeStatuses((prev) => ({ ...prev, [activeMode]: res.status }));
      onUpdateConfig(activeMode, {
        bridgeType,
        metaApiRegion,
        metaApiAccountId,
        symbolSuffix,
        brokerConnected: true,
        serverName: res.status.serverName || currentConfig.serverName,
        loginId: res.status.loginId || currentConfig.loginId,
      });
      if (typeof res.status.balance === 'number') {
        onUpdateBalance(activeMode, res.status.balance);
      }
      setMetaApiTokenInput('');
      setWebhookSecretInput('');
      onNotify(
        isTa
          ? `✅ MT5 ${activeMode} (${bridgeType === 'METAAPI' ? 'MetaApi Cloud' : 'EA Webhook'}) வெற்றிகரமாக இணைக்கப்பட்டது!`
          : `✅ MT5 ${activeMode} connected via ${bridgeType === 'METAAPI' ? 'MetaApi Cloud' : 'EA Webhook'}!`
      );
    } finally {
      setIsConnectingBridge(false);
    }
  };

  const handleDisconnectBridge = async () => {
    if (activeMode !== 'DEMO' && activeMode !== 'LIVE') return;
    const res = await disconnectMt5Bridge(activeMode);
    if (res.success) {
      setBridgeStatuses((prev) => {
        const next = { ...prev };
        delete next[activeMode];
        return next;
      });
      onUpdateConfig(activeMode, { brokerConnected: false });
      onNotify(`Disconnected MT5 ${activeMode} broker bridge.`);
    }
  };

  const handleSyncBridge = async () => {
    if (activeMode !== 'DEMO' && activeMode !== 'LIVE') return;
    setIsSyncingBridge(true);
    try {
      const res = await syncMt5Account(activeMode);
      if (!res.success || !res.status) {
        onNotify(`Sync failed: ${res.error || 'Unable to sync MT5 account'}`);
        return;
      }
      setBridgeStatuses((prev) => ({ ...prev, [activeMode]: res.status }));
      if (typeof res.status.balance === 'number') {
        onUpdateBalance(activeMode, res.status.balance);
      }
      onNotify(
        `🔄 Synced MT5 ${activeMode}: Balance $${(res.status.balance ?? 0).toFixed(2)} (${res.positions?.length ?? 0} live positions)`
      );
    } finally {
      setIsSyncingBridge(false);
    }
  };

  const handleManualCloseTrade = async (tr: ExternalTradeRecord, livePx: number) => {
    if (tr.mode === 'DEMO' || tr.mode === 'LIVE') {
      setClosingTradeId(tr.id);
      try {
        const res = await closeMt5BrokerOrder({
          mode: tr.mode,
          positionId: tr.remotePositionId,
          symbol: tr.pair,
          direction: tr.direction === 'SELL' ? 'SELL' : 'BUY',
          lotSize: tr.lotSize || 0.1,
        });
        if (!res.success) {
          onNotify(`Broker close warning: ${res.error || 'Closed locally'}`);
        } else if (typeof res.balance === 'number') {
          onUpdateBalance(tr.mode, res.balance);
        }
      } finally {
        setClosingTradeId(null);
      }
    }
    onCloseTrade(tr.id, livePx);
  };

  const highImpactEvents = useMemo(
    () => fxCalendar.filter((e) => e.impact === 'HIGH').slice(0, 3),
    [fxCalendar]
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Header + Sub-Mode Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-sky-400">
              METATRADER 5 LIVE BRIDGE & EA ENGINE
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <Activity className="w-3 h-3" />
              {feedSource}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            <LineChart className="w-6 h-6 text-sky-400" />
            <span>MT5 Forex &amp; Gold ({subMode})</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {isTa
              ? 'நேரடி Forex / Gold விலைகளுடன் Paper பயிற்சி மற்றும் MetaApi / EA Bridge வழியாக Demo & Live MT5 வர்த்தகம்.'
              : 'Real-time Forex & Gold quotes with Paper practice and authenticated MetaApi / EA Webhook execution for Demo & Live MT5.'}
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
          {/* Balance & Broker Bridge Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Equity Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-400">
                  MT5 {activeMode} Equity
                </span>
                <div className="flex items-center gap-1.5">
                  {activeMode === 'PAPER' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBal(true);
                        setBalInput(String(balances.PAPER));
                      }}
                      className="text-slate-400 hover:text-white p-1 cursor-pointer"
                      title="Edit Paper Equity"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(activeMode === 'DEMO' || activeMode === 'LIVE') && isBrokerConnected && (
                    <button
                      type="button"
                      onClick={() => void handleSyncBridge()}
                      disabled={isSyncingBridge}
                      className="px-2 py-0.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSyncingBridge ? 'animate-spin' : ''}`} />
                      <span>Sync</span>
                    </button>
                  )}
                </div>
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
                  ${(balances[activeMode] ?? 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    {activeBridgeStatus?.currency || 'USD'}
                  </span>
                </div>
              )}

              <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
                <div>
                  Open: {openTrades.length} · Margin Used: $
                  {openTrades.reduce((a, t) => a + t.amount, 0).toFixed(2)}
                </div>
                {activeBridgeStatus?.connected && activeBridgeStatus.freeMargin !== undefined && (
                  <div className="text-emerald-400">
                    Free Margin: ${activeBridgeStatus.freeMargin.toFixed(2)} · 1:
                    {activeBridgeStatus.leverage || 100}
                  </div>
                )}
              </div>
            </div>

            {/* Broker Bridge Panel */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-sky-400" />
                  <span className="text-xs font-mono font-bold text-slate-200">
                    MT5 {activeMode} Broker Bridge Configuration
                  </span>
                  {activeMode === 'PAPER' ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold">
                      LOCAL PRACTICE + LIVE QUOTES
                    </span>
                  ) : isBrokerConnected ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      CONNECTED ({activeBridgeStatus?.bridgeType})
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold">
                      NOT CONNECTED
                    </span>
                  )}
                </div>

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
                  <span>Auto-EA: {currentConfig.autoSignalEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {activeMode === 'PAPER' ? (
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-400 font-mono leading-relaxed">
                  {isTa
                    ? 'PAPER பயன்முறையில் நேரடி Forex / Gold சந்தை விலைகளைப் பயன்படுத்தி எந்த broker கணக்கும் இல்லாமல் பயிற்சி செய்யலாம். Real / Demo MT5 கணக்கில் வர்த்தகம் செய்ய மேலே DEMO அல்லது LIVE தேர்ந்தெடுக்கவும்.'
                    : 'Practice risk-free on real-time Forex & Gold prices. Switch to DEMO or LIVE above to link your MetaApi Cloud account or custom MT5 EA Bridge Webhook.'}
                </div>
              ) : (
                <form onSubmit={handleConnectBridge} className="space-y-3">
                  {/* Bridge Type Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
                      <button
                        type="button"
                        onClick={() => setBridgeType('METAAPI')}
                        className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                          bridgeType === 'METAAPI'
                            ? 'bg-sky-500/20 text-sky-300 font-bold border border-sky-500/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        MetaApi Cloud (Direct MT5)
                      </button>
                      <button
                        type="button"
                        onClick={() => setBridgeType('EA_WEBHOOK')}
                        className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                          bridgeType === 'EA_WEBHOOK'
                            ? 'bg-sky-500/20 text-sky-300 font-bold border border-sky-500/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        EA Webhook Bridge (VPS/PineConnector)
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {isBrokerConnected && (
                        <button
                          type="button"
                          onClick={() => void handleDisconnectBridge()}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 flex items-center gap-1 cursor-pointer"
                        >
                          <Unplug className="w-3.5 h-3.5" />
                          <span>Disconnect</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={isConnectingBridge}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>
                          {isConnectingBridge
                            ? 'Verifying...'
                            : isBrokerConnected
                            ? 'Reconnect / Update'
                            : 'Verify & Connect MT5'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {bridgeType === 'METAAPI' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-mono text-slate-400 mb-1">
                          MetaApi Region
                        </label>
                        <select
                          value={metaApiRegion}
                          onChange={(e) => setMetaApiRegion(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-sky-500"
                        >
                          {ALLOWED_METAAPI_REGIONS.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-mono text-slate-400 mb-1">
                          MetaApi Account ID
                        </label>
                        <input
                          type="text"
                          value={metaApiAccountId}
                          onChange={(e) => setMetaApiAccountId(e.target.value)}
                          placeholder="e.g. 865d3a4d-3803-..."
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-mono text-slate-400 mb-1">
                          MetaApi Auth Token{' '}
                          {activeBridgeStatus?.hasMetaApiToken || serverDefaultTokenConfigured
                            ? `(${activeBridgeStatus?.metaApiTokenPreview || 'Server Saved'})`
                            : ''}
                        </label>
                        <input
                          type="password"
                          value={metaApiTokenInput}
                          onChange={(e) => setMetaApiTokenInput(e.target.value)}
                          placeholder={
                            activeBridgeStatus?.hasMetaApiToken || serverDefaultTokenConfigured
                              ? 'Stored encrypted on server (leave blank to keep)'
                              : 'Paste MetaApi API Token'
                          }
                          autoComplete="off"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-mono text-slate-400 mb-1">
                          Symbol Suffix (Optional)
                        </label>
                        <input
                          type="text"
                          value={symbolSuffix}
                          onChange={(e) => setSymbolSuffix(e.target.value)}
                          placeholder="e.g. m or .raw (Exness)"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        value={currentConfig.serverName || ''}
                        onChange={(e) => onUpdateConfig(activeMode, { serverName: e.target.value })}
                        placeholder="Broker Server (e.g. Exness-MT5Real)"
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="text"
                        value={currentConfig.loginId || ''}
                        onChange={(e) => onUpdateConfig(activeMode, { loginId: e.target.value })}
                        placeholder={`MT5 ${activeMode} Login ID`}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="url"
                        value={currentConfig.webhookUrl || ''}
                        onChange={(e) => onUpdateConfig(activeMode, { webhookUrl: e.target.value })}
                        placeholder="https://your-ea-bridge.com/webhook"
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="password"
                        value={webhookSecretInput}
                        onChange={(e) => setWebhookSecretInput(e.target.value)}
                        placeholder={
                          activeBridgeStatus?.hasWebhookSecret
                            ? 'Bridge Secret saved (blank to keep)'
                            : 'Optional X-Bridge-Secret'
                        }
                        autoComplete="off"
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                    <span>
                      {isTa
                        ? 'பாதுகாப்பு: MetaApi Token மற்றும் Webhook Secret server-இல் AES-256 மூலம் encrypt செய்து மட்டுமே சேமிக்கப்படும்.'
                        : 'Security: MetaApi Tokens & Webhook Secrets stay encrypted in the server vault and are never stored in browser storage.'}
                    </span>
                    {activeBridgeStatus?.serverName && (
                      <span className="text-sky-300">
                        {activeBridgeStatus.serverName}
                        {activeBridgeStatus.loginId ? ` #${activeBridgeStatus.loginId}` : ''}
                      </span>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Live Chart + Signal Readout */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-white">
                  {instrument.symbol} Live Chart
                </span>
                <span className="text-sm font-mono font-extrabold text-sky-400 tabular-nums">
                  {currentPrice.toFixed(decimals)}
                </span>
                <div className="inline-flex p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
                  {(['1m', '5m', '15m'] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        timeframe === tf
                          ? 'bg-slate-800 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void fetchLiveMarket()}
                  disabled={isFetchingFeed}
                  className="p-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  title="Refresh Live Quotes"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isFetchingFeed ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span
                  className={`px-2.5 py-1 rounded-md font-bold border ${
                    analysis.verdict === 'CALL'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : analysis.verdict === 'PUT'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-slate-950 text-slate-300 border-slate-800'
                  }`}
                >
                  SIGNAL: {analysis.verdict === 'CALL' ? 'BUY' : analysis.verdict === 'PUT' ? 'SELL' : 'WAIT'} (
                  {analysis.confidence}%)
                </span>
                <span className="px-2 py-1 rounded-md bg-slate-950 border border-slate-800 text-slate-300 tabular-nums">
                  RSI: {analysis.rsi14.toFixed(1)}
                </span>
              </div>
            </div>

            <BinaryCandleChart
              symbol={instrument.symbol}
              candles={candles}
              analysis={analysis}
              openTrades={openTrades}
              decimals={decimals}
              dataSource={feedSource}
              interval={timeframe}
            />

            {(isTa ? analysis.reasonsTa : analysis.reasons).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 pt-1">
                {(isTa ? analysis.reasonsTa : analysis.reasons).slice(0, 3).map((r, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                    • {r}
                  </span>
                ))}
              </div>
            )}

            {highImpactEvents.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-[11px] font-mono text-amber-300">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span className="font-bold">High-Impact Forex News:</span>
                {highImpactEvents.map((ev, i) => (
                  <span key={ev.id || i} className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200">
                    {ev.country} · {language === 'ta' && ev.titleTa ? ev.titleTa : language === 'si' && ev.titleSi ? ev.titleSi : ev.title} ({formatChartTimestamp(ev.timestamp, { compact: true })})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Order Ticket + Active Positions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Order Ticket */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">MT5 Order Execution</h2>
                <span className="text-xs font-mono text-sky-400 tabular-nums">
                  {instrument.symbol}: {currentPrice.toFixed(decimals)}
                </span>
              </div>

              {(activeMode === 'DEMO' || activeMode === 'LIVE') && !isBrokerConnected && (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>
                    {isTa
                      ? `மேலே MetaApi அல்லது EA Webhook இணைத்த பிறகு ${activeMode} order போடலாம்.`
                      : `Link your MetaApi account or EA Webhook above to enable ${activeMode} order execution.`}
                  </span>
                </div>
              )}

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
                      min="0"
                      max="100"
                      value={lotSize}
                      onChange={(e) => setLotSize(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">Margin (USD)</label>
                    <input
                      type="number"
                      min="0"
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
                    disabled={isExecutingOrder}
                    onClick={() => void executeOrder('BUY')}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-slate-950 font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <TrendingUp className="w-4 h-4" />
                    <span>{isExecutingOrder ? 'Sending...' : 'BUY / LONG'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExecutingOrder}
                    onClick={() => void executeOrder('SELL')}
                    className="py-2.5 px-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-xs font-mono rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <TrendingDown className="w-4 h-4" />
                    <span>{isExecutingOrder ? 'Sending...' : 'SELL / SHORT'}</span>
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
                <span className="text-xs font-mono text-slate-400">
                  {activeMode === 'PAPER'
                    ? 'Auto-closes at SL / TP (Live Quotes)'
                    : 'Managed via Broker SL / TP'}
                </span>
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
                            <td className="py-2.5 pr-3">
                              <span className="font-bold text-white block">{tr.pair}</span>
                              {tr.executionVenue && (
                                <span className="text-[10px] text-slate-500">{tr.executionVenue}</span>
                              )}
                            </td>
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
                                disabled={closingTradeId === tr.id}
                                onClick={() => void handleManualCloseTrade(tr, livePx)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded text-[11px] cursor-pointer"
                              >
                                {closingTradeId === tr.id ? 'Closing...' : 'Close'}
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
            <h2 className="text-sm font-bold text-white">
              MT5 Closed Trade History ({settledTrades.length})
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
