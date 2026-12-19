import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Radar,
  KeyRound,
  Play,
  Pause,
  RotateCw,
  ShieldCheck,
  Target,
  TrendingUp,
  TrendingDown,
  Lock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Trash2,
  PlugZap,
  SlidersHorizontal,
  Send,
  Radio,
  Copy,
  Check,
  ExternalLink,
  Search,
  FileSpreadsheet,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import { BotModel, CryptoTicker, ExchangeKeyConfig, Order } from '../../types/trading';
import { ExternalTradeRecord } from '../../types/navigation';
import { Language } from '../../services/languageService';
import { sanitizeExternalHttpUrl } from '../../utils/safeUrl';
import {
  fetchRealExchangeAccount,
  hasRealExchangeCredentials,
  maskApiKeyForDisplay,
  submitRealExchangeOrder,
} from '../../services/exchangeExecutionService';
import {
  detectTelegramChatIds,
  fetchScannerChannelServerStatus,
  formatMorningGreetingTelegramMessage,
  getMorningScheduleState,
  normalizeTelegramBotToken,
  normalizeTelegramChatId,
  sendTelegramAlert,
  shouldSendMorningGreetingNow,
  shouldSendPreSignalMorningGreeting,
  validateTelegramCredentials,
} from '../../services/telegramService';
import {
  buildManualCandidateTelegramSignal,
  computeScannerPositionUnrealizedPnl,
  computeScannerSignalAccounting,
  createDefaultScannerSingleBotState,
  createDefaultTelegramChannelConfig,
  DEFAULT_SCANNER_CHANNEL_LINK,
  evaluateScannerSingleBotTick,
  fmtScannerPx,
  formatScannerChannelSignalHtml,
  formatScannerPerformanceReportHtml,
  loadScannerSingleBotState,
  mergeScannerServerPullState,
  PendingRealScannerOrder,
  PendingTelegramSignal,
  preserveGuestTokenOnAuthLoad,
  sanitizeChannelInviteLink,
  saveScannerSingleBotState,
  ScannedCoinCandidate,
  ScannerBotMode,
  ScannerBotPosition,
  ScannerSingleBotState,
  scoreLocalTickersForScanner,
} from '../../services/scannerSingleBotEngine';
import {
  fetchServerScannerBotState,
  syncServerScannerBot,
} from '../../services/serverRunnerClient';
import { auth } from '../../services/firebase';
import { MonthlyReportModal } from '../History/MonthlyReportView';

interface CoinScannerSingleBotWorkspaceProps {
  isVisible: boolean;
  tickers: CryptoTicker[];
  userId?: string | null;
  language?: Language;
  defaultTelegramToken?: string;
  defaultTelegramChatId?: string;
  morningGreetingEnabled?: boolean;
  profileMorningGreetingDate?: string;
  onMorningGreetingSent?: (dateKey: string, targetChatId: string) => void;
  bots?: BotModel[];
  orders?: Order[];
  externalTrades?: ExternalTradeRecord[];
}

export const CoinScannerSingleBotWorkspace: React.FC<CoinScannerSingleBotWorkspaceProps> = ({
  isVisible,
  tickers,
  userId,
  language = 'en',
  defaultTelegramToken = '',
  defaultTelegramChatId = '',
  morningGreetingEnabled = true,
  profileMorningGreetingDate = '',
  onMorningGreetingSent,
  bots = [],
  orders = [],
  externalTrades = [],
}) => {
  const [botState, setBotState] = useState<ScannerSingleBotState>(() =>
    loadScannerSingleBotState(userId)
  );

  const [candidates, setCandidates] = useState<ScannedCoinCandidate[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerSource, setScannerSource] = useState<string>('LOCAL_LIVE');
  const [apiTesting, setApiTesting] = useState(false);
  const [apiBalanceUsd, setApiBalanceUsd] = useState<number | null>(null);
  const [apiStatusMsg, setApiStatusMsg] = useState<string | null>(null);
  const [apiErrorMsg, setApiErrorMsg] = useState<string | null>(null);
  const [showApiPanel, setShowApiPanel] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState<string>(botState.separateApiKey.apiKey || '');
  const [apiSecretDraft, setApiSecretDraft] = useState<string>(botState.separateApiKey.apiSecret || '');

  // Dedicated Telegram Channel Setup UI State
  const tgConfig = botState.telegramChannel || createDefaultTelegramChannelConfig();
  const [showChannelPanel, setShowChannelPanel] = useState<boolean>(
    () => !tgConfig.channelId
  );
  const [tgTokenDraft, setTgTokenDraft] = useState<string>(tgConfig.botToken || '');
  const [tgChannelIdDraft, setTgChannelIdDraft] = useState<string>(tgConfig.channelId || '');
  const [tgInviteLinkDraft, setTgInviteLinkDraft] = useState<string>(
    tgConfig.channelInviteLink || DEFAULT_SCANNER_CHANNEL_LINK
  );
  const [tgStatusMsg, setTgStatusMsg] = useState<string | null>(null);
  const [tgErrorMsg, setTgErrorMsg] = useState<string | null>(null);
  const [tgTesting, setTgTesting] = useState(false);
  const [tgDetecting, setTgDetecting] = useState(false);
  const [detectedChats, setDetectedChats] = useState<Array<{ chatId: string; label: string; type: string }>>([]);
  const [copiedPreviewId, setCopiedPreviewId] = useState<string | null>(null);
  const [copiedBotHandle, setCopiedBotHandle] = useState(false);
  const [showTgToken, setShowTgToken] = useState(false);
  const [dismissedTgWarning, setDismissedTgWarning] = useState(false);
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState(false);
  const [serverBotStatus, setServerBotStatus] = useState<{
    configured: boolean;
    botUsername?: string;
    botName?: string;
    error?: string;
  }>({ configured: false });
  const [customBotUsername, setCustomBotUsername] = useState<string>('');

  const stateRef = useRef(botState);
  stateRef.current = botState;
  const tgTokenDraftRef = useRef(tgTokenDraft);
  tgTokenDraftRef.current = tgTokenDraft;
  const tgChannelIdDraftRef = useRef(tgChannelIdDraft);
  tgChannelIdDraftRef.current = tgChannelIdDraft;
  const isTokenFocusedRef = useRef(false);
  const tokenEditedByUserRef = useRef(false);
  const tickersRef = useRef(tickers);
  tickersRef.current = tickers;
  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;
  const pendingRealQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Check if a Telegram Bot Token is pre-configured securely on the server (.env) & auto-detect channel ID
  useEffect(() => {
    let active = true;
    void fetchScannerChannelServerStatus().then((status) => {
      if (!active) return;
      if (!status.serverTokenConfigured) {
        setServerBotStatus({
          configured: false,
          error: status.error,
        });
        return;
      }
      setServerBotStatus({
        configured: true,
        botUsername: status.botUsername,
        botName: status.botName,
        error: undefined,
      });

      if (status.chats && status.chats.length > 0) {
        setDetectedChats(status.chats);
      }
      if (status.detectedChannelId && !stateRef.current.telegramChannel?.channelId) {
        setTgChannelIdDraft(status.detectedChannelId);
        setBotState((prev) => ({
          ...prev,
          telegramChannel: {
            ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
            enabled: true,
            channelId: status.detectedChannelId!,
            channelInviteLink:
              prev.telegramChannel?.channelInviteLink || DEFAULT_SCANNER_CHANNEL_LINK,
          },
        }));
        setTgStatusMsg(
          `✅ @${status.botUsername || 'Auvyq_Signal_Bot'} auto-connected to Channel ${status.detectedChannelLabel || status.detectedChannelId}!`
        );
      }
    });
    return () => {
      active = false;
    };
  }, [isVisible]);

  // Reload isolated state strictly when signed-in userId changes (never overwrite on async profile token updates)
  useEffect(() => {
    const loaded = loadScannerSingleBotState(userId);
    const pendingToken = normalizeTelegramBotToken(
      tgTokenDraftRef.current || stateRef.current.telegramChannel?.botToken
    );
    const mergedState = preserveGuestTokenOnAuthLoad(loaded, pendingToken);
    const savedTok = normalizeTelegramBotToken(mergedState.telegramChannel?.botToken);
    setBotState(mergedState);
    setApiKeyDraft(mergedState.separateApiKey.apiKey || '');
    setApiSecretDraft(mergedState.separateApiKey.apiSecret || '');
    if (!isTokenFocusedRef.current) {
      setTgTokenDraft(savedTok);
    }
    setTgChannelIdDraft(mergedState.telegramChannel.channelId || '');
    setTgInviteLinkDraft(
      mergedState.telegramChannel.channelInviteLink || DEFAULT_SCANNER_CHANNEL_LINK
    );
    setApiBalanceUsd(null);
  }, [userId]);

  // Persist strictly to isolated localStorage namespace
  useEffect(() => {
    saveScannerSingleBotState(botState, userId);
  }, [botState, userId]);

  const knownScannerRevisionRef = useRef<number>(0);
  const cachedTokenRef = useRef<string | null>(null);
  const scannerPullInFlightRef = useRef<boolean>(false);

  // Cache Firebase ID token for keepalive visibility handoff when phone screen locks
  useEffect(() => {
    if (!userId) {
      cachedTokenRef.current = null;
      return;
    }
    let cancelled = false;
    const refresh = () => {
      auth.currentUser
        ?.getIdToken()
        .then((tok) => {
          if (!cancelled && tok) cachedTokenRef.current = tok;
        })
        .catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 15 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [userId]);

  const pullScannerFromServer = useCallback(async () => {
    if (!userId || scannerPullInFlightRef.current) return;
    scannerPullInFlightRef.current = true;
    try {
      const tok = await auth.currentUser?.getIdToken().catch(() => null);
      if (tok) cachedTokenRef.current = tok;
      const res = await fetchServerScannerBotState(tok || cachedTokenRef.current);
      if (!res?.hasScanner || !res.scannerBot) return;
      const srvRev = res.scannerBotRevision || 0;
      if (srvRev > knownScannerRevisionRef.current) {
        knownScannerRevisionRef.current = srvRev;
        const srv = res.scannerBot;
        const merged = mergeScannerServerPullState(
          stateRef.current,
          srv,
          normalizeTelegramBotToken(tgTokenDraftRef.current),
          normalizeTelegramChatId(tgChannelIdDraftRef.current)
        );
        setBotState((prev) =>
          mergeScannerServerPullState(
            prev,
            srv,
            normalizeTelegramBotToken(tgTokenDraftRef.current),
            normalizeTelegramChatId(tgChannelIdDraftRef.current)
          )
        );
        if (!isTokenFocusedRef.current && merged.telegramChannel?.botToken && !tgTokenDraftRef.current) {
          setTgTokenDraft(merged.telegramChannel.botToken);
        }
        if (merged.telegramChannel?.channelId && !tgChannelIdDraftRef.current) {
          setTgChannelIdDraft(merged.telegramChannel.channelId);
        }
      }
    } finally {
      scannerPullInFlightRef.current = false;
    }
  }, [userId]);

  // Initial pull-before-push when authenticated user loads scanner workspace
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void pullScannerFromServer().then(() => {
      if (cancelled) return;
      void syncServerScannerBot({
        scannerBot: stateRef.current,
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        knownScannerRevision: knownScannerRevisionRef.current,
        syncReason: 'USER_ACTION',
        cachedToken: cachedTokenRef.current,
      }).then((syncRes) => {
        if (syncRes?.success && typeof syncRes.scannerBotRevision === 'number') {
          knownScannerRevisionRef.current = Math.max(
            knownScannerRevisionRef.current,
            syncRes.scannerBotRevision
          );
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, pullScannerFromServer]);

  // Debounced push of scanner edits/trades to Cloud Server
  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(() => {
      void syncServerScannerBot({
        scannerBot: stateRef.current,
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        knownScannerRevision: knownScannerRevisionRef.current,
        syncReason: 'USER_ACTION',
        cachedToken: cachedTokenRef.current,
      }).then((syncRes) => {
        if (syncRes?.success && syncRes.needsClientPull) {
          void pullScannerFromServer();
        } else if (syncRes?.success && typeof syncRes.scannerBotRevision === 'number') {
          knownScannerRevisionRef.current = Math.max(
            knownScannerRevisionRef.current,
            syncRes.scannerBotRevision
          );
        }
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [
    userId,
    botState.status,
    botState.config,
    botState.telegramChannel,
    botState.activePosition?.id,
    botState.activePosition?.tp1Hit,
    botState.activePosition?.tp2Hit,
    botState.trackedSignals?.length,
    botState.trades.length,
    botState.signalsSentCount,
    pullScannerFromServer,
  ]);

  // Phone screen lock / unlock visibility handoff for Scan Signals
  useEffect(() => {
    if (!userId) return;
    const pushHidden = () => {
      void syncServerScannerBot({
        scannerBot: stateRef.current,
        clientVisible: false,
        knownScannerRevision: knownScannerRevisionRef.current,
        syncReason: 'VISIBILITY_HIDE',
        keepalive: true,
        cachedToken: cachedTokenRef.current,
      });
    };
    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        pushHidden();
      } else {
        void pullScannerFromServer().then(() => {
          void syncServerScannerBot({
            scannerBot: stateRef.current,
            clientVisible: true,
            knownScannerRevision: knownScannerRevisionRef.current,
            syncReason: 'HEARTBEAT',
            cachedToken: cachedTokenRef.current,
          });
        });
      }
    };
    window.addEventListener('pagehide', pushHidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', pushHidden);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [userId, pullScannerFromServer]);

  const isSignalOnly = botState.config.mode === 'SIGNAL_ONLY';
  const effectiveTgToken = normalizeTelegramBotToken(tgConfig.botToken || tgTokenDraft);
  const effectiveTgChannelId = normalizeTelegramChatId(
    tgConfig.channelId || tgChannelIdDraft
  );
  const isTelegramTokenReady = Boolean(
    effectiveTgToken.includes(':') || serverBotStatus.configured
  );
  const isTelegramChannelReady = Boolean(
    isTelegramTokenReady && effectiveTgChannelId.length >= 2
  );

  const runLiveScan = useCallback(async () => {
    const cfg = stateRef.current.config;
    setIsScanning(true);
    try {
      const endpoint =
        cfg.marketType === 'FUTURES'
          ? '/api/market/futures-scanner?limit=16'
          : '/api/market/spot-scanner?limit=16';
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          const mapped: ScannedCoinCandidate[] = json.data
            .filter((row: any) => row && typeof row.symbol === 'string' && Number(row.price) > 0)
            .map((row: any) => ({
              symbol: String(row.symbol),
              price: Number(row.price),
              change24h: Number(row.change24h || 0),
              volatilityPct: Number(row.volatilityPct || 0),
              volume24h: Number(row.volume24h || 0),
              rangePositionPct: Number(row.rangePositionPct ?? 50),
              score: Number(row.score || 60),
              recommendedSide:
                cfg.marketType === 'SPOT'
                  ? 'LONG'
                  : row.recommendedSide === 'SHORT'
                  ? 'SHORT'
                  : 'LONG',
              reason: String(row.reason || 'Live Exchange Scanner Signal'),
              source: cfg.marketType === 'FUTURES' ? 'BINANCE_FUTURES_SCANNER' : 'BINANCE_SPOT_SCANNER',
            }))
            .sort((a: ScannedCoinCandidate, b: ScannedCoinCandidate) => b.score - a.score);

          if (mapped.length > 0) {
            setCandidates(mapped);
            setScannerSource(mapped[0].source);
            setIsScanning(false);
            return;
          }
        }
      }
    } catch {
      // Fallback cleanly to tracked tickers
    }
    const local = scoreLocalTickersForScanner(tickersRef.current, cfg);
    setCandidates(local);
    setScannerSource('LIVE_TRACKED_TICKERS');
    setIsScanning(false);
  }, []);

  // Initial scan on open or market type change
  useEffect(() => {
    if (!isVisible && candidates.length > 0) return;
    void runLiveScan();
  }, [isVisible, botState.config.marketType, botState.config.sidePreference, runLiveScan]);

  const dispatchRealOrdersIfAny = useCallback(
    async (pending: PendingRealScannerOrder[], currentState: ScannerSingleBotState) => {
      if (currentState.config.mode === 'SIGNAL_ONLY') return;
      if (pending.length === 0) return;
      if (!hasRealExchangeCredentials(currentState.separateApiKey)) return;

      const task = pendingRealQueueRef.current.then(async () => {
        for (const ord of pending) {
          try {
            await submitRealExchangeOrder(currentState.separateApiKey, {
              symbol: ord.symbol,
              side: ord.side,
              type: 'MARKET',
              marketType: ord.marketType,
              quantity: ord.quantity,
              quoteOrderQty: ord.quoteOrderQty,
              leverage: ord.leverage,
              marginType: currentState.config?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
              reduceOnly: ord.reduceOnly,
              positionSide: ord.positionSide,
            });
          } catch (err: any) {
            const errMsg = err?.message || 'Separate API order rejected';
            setBotState((prev) => {
              const shouldRollbackEntry =
                ord.stage === 'ENTRY' &&
                prev.activePosition &&
                prev.activePosition.symbol === ord.symbol;
              return {
                ...prev,
                ...(shouldRollbackEntry ? { activePosition: null } : {}),
                logs: [
                  {
                    id: `sc_err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                    timestamp: new Date().toISOString(),
                    level: 'WARN' as const,
                    message: shouldRollbackEntry
                      ? `⚠️ [ENTRY ROLLED BACK] Exchange rejected ${ord.side} ${ord.symbol}: ${errMsg}`
                      : `⚠️ [EXCHANGE API ERROR] ${errMsg}`,
                  },
                  ...(prev.logs || []),
                ].slice(0, 80),
              };
            });
            if (ord.stage === 'ENTRY') {
              break;
            }
          }
        }
      });

      pendingRealQueueRef.current = task.catch(() => undefined);
      await task;
    },
    []
  );

  const morningLockRef = useRef<Set<string>>(new Set());
  const morningInFlightRef = useRef<Promise<void> | null>(null);

  const ensureMorningGreetingBeforeScannerSignal = useCallback(
    async (
      token: string,
      useServerToken: boolean,
      chatId: string,
      greetingMode: 'PRESIGNAL' | 'MORNING_WINDOW' = 'PRESIGNAL'
    ) => {
      if (morningInFlightRef.current) {
        await morningInFlightRef.current;
        return;
      }
      const schedule = getMorningScheduleState(Date.now());
      const lockKey = `${chatId}:${schedule.dateKey}`;
      if (morningLockRef.current.has(lockKey)) return;

      const sameAsProfileChat =
        Boolean(defaultTelegramChatId) &&
        normalizeTelegramChatId(defaultTelegramChatId) === chatId;
      const chanLastDate = stateRef.current?.telegramChannel?.lastMorningGreetingDate || '';
      const effectiveLastDate =
        sameAsProfileChat && (profileMorningGreetingDate || '') > chanLastDate
          ? profileMorningGreetingDate
          : chanLastDate;

      const isDue =
        greetingMode === 'MORNING_WINDOW'
          ? shouldSendMorningGreetingNow(
              {
                telegramEnabled: true,
                morningGreetingEnabled,
                telegramBotToken: token || (useServerToken ? 'server:token' : ''),
                telegramChatId: chatId,
                lastMorningGreetingDate: effectiveLastDate,
              } as any,
              schedule.dateKey,
              schedule.isMorningWindow
            )
          : shouldSendPreSignalMorningGreeting(
              morningGreetingEnabled,
              effectiveLastDate,
              schedule.dateKey,
              schedule.isPreNoon
            );

      if (!isDue) {
        return;
      }

      morningLockRef.current.add(lockKey);
      const task = (async () => {
        try {
          const morningHtml = formatMorningGreetingTelegramMessage(language);
          const greetRes = await sendTelegramAlert({
            botToken: token,
            useServerScannerToken: useServerToken,
            chatId,
            message: morningHtml,
          });
          if (greetRes.success) {
            onMorningGreetingSent?.(schedule.dateKey, chatId);
            setBotState((prev) => ({
              ...prev,
              telegramChannel: {
                ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
                lastMorningGreetingDate: schedule.dateKey,
              },
              logs: [
                {
                  id: `tg_morn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  timestamp: new Date().toISOString(),
                  level: 'SUCCESS' as const,
                  message:
                    greetingMode === 'MORNING_WINDOW'
                      ? `☀️ [MORNING GREETING] "Good morning AUVYQ trader" sent to Channel (${chatId})`
                      : `☀️ [MORNING GREETING] "Good morning AUVYQ trader" sent before first signal (${chatId})`,
                },
                ...(prev.logs || []),
              ].slice(0, 80),
            }));
            if (greetingMode === 'PRESIGNAL') {
              await new Promise((r) => setTimeout(r, 350));
            }
          } else {
            morningLockRef.current.delete(lockKey);
          }
        } finally {
          morningInFlightRef.current = null;
        }
      })();

      morningInFlightRef.current = task;
      await task;
    },
    [
      defaultTelegramChatId,
      language,
      morningGreetingEnabled,
      onMorningGreetingSent,
      profileMorningGreetingDate,
    ]
  );

  // Automatic morning window greeting (05:00–11:59 local time) for Scanner Telegram Channel even before signals fire
  useEffect(() => {
    const checkScannerMorningWindow = () => {
      const channel = stateRef.current?.telegramChannel;
      if (!channel?.enabled || !morningGreetingEnabled) return;
      const chatId = normalizeTelegramChatId(channel.channelId);
      const token =
        normalizeTelegramBotToken(channel.botToken) || normalizeTelegramBotToken(defaultTelegramToken);
      const useServerToken = !token.includes(':') && serverBotStatus.configured;
      if ((!token.includes(':') && !useServerToken) || !chatId) return;
      void ensureMorningGreetingBeforeScannerSignal(token, useServerToken, chatId, 'MORNING_WINDOW');
    };

    const initTimer = window.setTimeout(checkScannerMorningWindow, 1200);
    const interval = window.setInterval(checkScannerMorningWindow, 5 * 60_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [
    botState.telegramChannel?.enabled,
    botState.telegramChannel?.channelId,
    botState.telegramChannel?.botToken,
    botState.telegramChannel?.lastMorningGreetingDate,
    defaultTelegramToken,
    ensureMorningGreetingBeforeScannerSignal,
    morningGreetingEnabled,
    profileMorningGreetingDate,
    serverBotStatus.configured,
  ]);

  const dispatchTelegramSignalsIfAny = useCallback(
    async (signals: PendingTelegramSignal[], currentState: ScannerSingleBotState) => {
      if (signals.length === 0) return;
      const channel = currentState.telegramChannel || createDefaultTelegramChannelConfig();
      if (!channel.enabled) return;

      const token =
        normalizeTelegramBotToken(channel.botToken) || normalizeTelegramBotToken(defaultTelegramToken);
      const chatId = normalizeTelegramChatId(channel.channelId);
      const useServerToken = !token.includes(':') && serverBotStatus.configured;

      if ((!token.includes(':') && !useServerToken) || !chatId) {
        setBotState((prev) => ({
          ...prev,
          logs: [
            {
              id: `tg_pend_${Date.now()}`,
              timestamp: new Date().toISOString(),
              level: 'WARN' as const,
              message:
                '📢 Signal generated locally — finish linking Channel ID in "Channel Setup" (click Auto-Detect Channel ID) to auto-post to Telegram.',
            },
            ...(prev.logs || []),
          ].slice(0, 80),
        }));
        return;
      }

      await ensureMorningGreetingBeforeScannerSignal(token, useServerToken, chatId);

      for (const sig of signals) {
        const res = await sendTelegramAlert({
          botToken: token,
          useServerScannerToken: useServerToken,
          chatId,
          message: sig.htmlMessage,
        });
        if (res.success) {
          setBotState((prev) => ({
            ...prev,
            logs: [
              {
                id: `tg_dlv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                timestamp: new Date().toISOString(),
                level: 'SUCCESS' as const,
                message: `✅ [TELEGRAM POSTED] ${sig.stage} · ${sig.symbol} sent to Channel (${chatId})`,
              },
              ...(prev.logs || []),
            ].slice(0, 80),
          }));
        }
      }
    },
    [defaultTelegramToken, ensureMorningGreetingBeforeScannerSignal, serverBotStatus.configured]
  );

  // Live single-bot evaluation loop (4s ticks while RUNNING & screen visible; hidden screen runs on server)
  useEffect(() => {
    if (botState.status !== 'RUNNING') return;

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const curr = stateRef.current;
      if (curr.status !== 'RUNNING') return;

      const isRealMode = curr.config.mode === 'TESTNET' || curr.config.mode === 'LIVE';
      if (isRealMode && !hasRealExchangeCredentials(curr.separateApiKey)) {
        setBotState((prev) => ({
          ...prev,
          status: 'PAUSED',
          logs: [
            {
              id: `sc_key_req_${Date.now()}`,
              timestamp: new Date().toISOString(),
              level: 'WARN' as const,
              message: '⏸️ Paused: Connect this menu’s separate Exchange API key for TESTNET/LIVE execution.',
            },
            ...(prev.logs || []),
          ].slice(0, 80),
        }));
        return;
      }

      const res = evaluateScannerSingleBotTick({
        state: curr,
        tickers: tickersRef.current,
        candidates: candidatesRef.current,
      });

      if (res.changed) {
        setBotState(res.updatedState);
        if (res.pendingTelegramSignals.length > 0) {
          void dispatchTelegramSignalsIfAny(res.pendingTelegramSignals, res.updatedState);
        }
        if (res.pendingRealOrders.length > 0) {
          void dispatchRealOrdersIfAny(res.pendingRealOrders, res.updatedState);
        }
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [botState.status, dispatchRealOrdersIfAny, dispatchTelegramSignalsIfAny]);

  // Background refresh of coin scanner every 45s while running
  useEffect(() => {
    if (botState.status !== 'RUNNING') return;
    const scanTimer = setInterval(() => {
      void runLiveScan();
    }, 45_000);
    return () => clearInterval(scanTimer);
  }, [botState.status, runLiveScan]);

  const activeMarkPrice = useMemo(() => {
    if (!botState.activePosition) return 0;
    const t = tickers.find((tk) => tk.symbol === botState.activePosition?.symbol);
    if (t && t.price > 0) return t.price;
    const c = candidates.find((cn) => cn.symbol === botState.activePosition?.symbol);
    return (c && c.price > 0 ? c.price : 0) || botState.activePosition.entryPrice;
  }, [botState.activePosition, tickers, candidates]);

  const liveUnrealized = useMemo(() => {
    if (!botState.activePosition || !(activeMarkPrice > 0)) return { pnlUsd: 0, roiPct: 0 };
    return computeScannerPositionUnrealizedPnl(botState.activePosition, activeMarkPrice);
  }, [botState.activePosition, activeMarkPrice]);

  const accounting = useMemo(() => computeScannerSignalAccounting(botState), [botState]);

  const handleDismissTrackedSignal = (pos: ScannerBotPosition) => {
    const tk = tickers.find((t) => t.symbol === pos.symbol);
    const cd = candidates.find((c) => c.symbol === pos.symbol);
    const mark = (tk && tk.price > 0 ? tk.price : cd && cd.price > 0 ? cd.price : pos.entryPrice);
    const { pnlUsd } = computeScannerPositionUnrealizedPnl(pos, mark);
    const nowIso = new Date().toISOString();
    setBotState((prev) => ({
      ...prev,
      trackedSignals: (prev.trackedSignals || []).filter((s) => s.id !== pos.id),
      trades: [
        {
          id: `sc_man_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          symbol: pos.symbol,
          marketType: pos.marketType,
          side: pos.side,
          stage: 'MANUAL_CLOSE' as const,
          price: mark,
          quantity: 0,
          notionalUsd: 0,
          feeUsd: 0,
          pnlUsd: isSignalOnly ? 0 : pnlUsd,
          outcome: (pos.tp1Hit || pnlUsd >= 0 ? 'WIN' : 'LOSS') as 'WIN' | 'LOSS',
          reason: '[SIGNAL ONLY] Dismissed from Background Watch',
          mode: prev.config.mode,
          venue: 'TELEGRAM_SIGNAL_ONLY',
          positionId: pos.id,
          entryPrice: pos.entryPrice,
          tp1Price: pos.tp1Price,
          tp2Price: pos.tp2Price,
          tp3Price: pos.tp3Price,
          stopLossPrice: pos.stopLossPrice,
          leverage: pos.leverage,
          scanScore: pos.scanScore,
        },
        ...(prev.trades || []),
      ].slice(0, 1000),
      logs: [
        {
          id: `sc_manlog_${Date.now()}`,
          timestamp: nowIso,
          level: 'INFO' as const,
          message: `✖ Dismissed background signal watch for ${pos.symbol} @ ${fmtScannerPx(mark)}.`,
        },
        ...(prev.logs || []),
      ].slice(0, 80),
    }));
  };

  if (!isVisible) return null;

  const isTa = language === 'ta';
  const cfg = botState.config;
  const totalClosed = botState.winCount + botState.lossCount;
  const winRate = totalClosed > 0 ? (botState.winCount / totalClosed) * 100 : 0;
  const hasRecentTgError =
    accounting.latestTelegramStatus === 'FAILED' ||
    accounting.latestTelegramStatus === 'SKIPPED';
  const showTgDeliveryWarning =
    !dismissedTgWarning &&
    tgConfig.enabled &&
    (hasRecentTgError ||
      (!effectiveTgToken.includes(':') && Boolean(serverBotStatus.error)) ||
      (isSignalOnly && !isTelegramChannelReady));

  const handleToggleRun = () => {
    if (botState.status === 'RUNNING') {
      setBotState((prev) => ({
        ...prev,
        status: 'PAUSED',
        logs: [
          {
            id: `sc_pause_${Date.now()}`,
            timestamp: new Date().toISOString(),
            level: 'INFO' as const,
            message: '⏸️ Coin Scanner Signal Bot paused by user.',
          },
          ...(prev.logs || []),
        ].slice(0, 80),
      }));
      return;
    }

    if (
      (cfg.mode === 'TESTNET' || cfg.mode === 'LIVE') &&
      !hasRealExchangeCredentials(botState.separateApiKey)
    ) {
      setShowApiPanel(true);
      setApiErrorMsg(
        isTa
          ? 'TESTNET / LIVE இயக்க முதலில் இந்த தனி மெனுவின் API Key & Secret-ஐ இணைக்கவும்.'
          : 'Connect this menu’s separate API Key & Secret before starting in TESTNET or LIVE mode.'
      );
      return;
    }

    // Persist any unsaved channel fields before starting
    const normalizedTok = normalizeTelegramBotToken(tgTokenDraft);
    const normalizedCid = normalizeTelegramChatId(tgChannelIdDraft);
    const startedState: ScannerSingleBotState = {
      ...botState,
      status: 'RUNNING',
      telegramChannel: {
        ...(botState.telegramChannel || createDefaultTelegramChannelConfig()),
        botToken: normalizedTok || botState.telegramChannel?.botToken || '',
        channelId: normalizedCid || botState.telegramChannel?.channelId || '',
        channelInviteLink: tgInviteLinkDraft.trim() || DEFAULT_SCANNER_CHANNEL_LINK,
      },
    };

    const res = evaluateScannerSingleBotTick({
      state: startedState,
      tickers,
      candidates,
    });
    setBotState(res.updatedState);
    if (res.pendingTelegramSignals.length > 0) {
      void dispatchTelegramSignalsIfAny(res.pendingTelegramSignals, res.updatedState);
    }
    if (res.pendingRealOrders.length > 0) {
      void dispatchRealOrdersIfAny(res.pendingRealOrders, res.updatedState);
    }
  };

  const handleManualClosePosition = () => {
    const pos = botState.activePosition;
    if (!pos) return;
    const mark = activeMarkPrice > 0 ? activeMarkPrice : pos.entryPrice;
    const { pnlUsd } = computeScannerPositionUnrealizedPnl(pos, mark);
    const nowIso = new Date().toISOString();
    const isPaper = cfg.mode === 'PAPER';
    const isRealMode = cfg.mode === 'TESTNET' || cfg.mode === 'LIVE';

    if (isRealMode && hasRealExchangeCredentials(botState.separateApiKey)) {
      void dispatchRealOrdersIfAny(
        [
          {
            stage: 'MANUAL_CLOSE',
            symbol: pos.symbol,
            side: pos.side === 'LONG' ? 'SELL' : 'BUY',
            marketType: pos.marketType,
            quantity: pos.quantity,
            leverage: pos.leverage,
            reduceOnly: pos.marketType === 'FUTURES',
            positionSide: pos.marketType === 'FUTURES' ? pos.side : undefined,
          },
        ],
        botState
      );
    }

    const effectivePnlUsd = isPaper
      ? Math.max(-Number(pos.marginUsed.toFixed(2)), pnlUsd)
      : pnlUsd;

    setBotState((prev) => ({
      ...prev,
      status: 'PAUSED',
      paperBalanceUsd: isPaper
        ? Number((prev.paperBalanceUsd + Math.max(0, pos.marginUsed + effectivePnlUsd)).toFixed(2))
        : prev.paperBalanceUsd,
      realizedPnlUsd: isSignalOnly
        ? prev.realizedPnlUsd
        : Number((prev.realizedPnlUsd + effectivePnlUsd).toFixed(2)),
      winCount: isSignalOnly ? prev.winCount : effectivePnlUsd >= 0 ? prev.winCount + 1 : prev.winCount,
      lossCount: isSignalOnly ? prev.lossCount : effectivePnlUsd < 0 ? prev.lossCount + 1 : prev.lossCount,
      lastClosedAtMs: Date.now(),
      activePosition: null,
      trades: [
        {
          id: `sc_man_${Date.now()}`,
          timestamp: nowIso,
          symbol: pos.symbol,
          marketType: pos.marketType,
          side: pos.side,
          stage: 'MANUAL_CLOSE' as const,
          price: mark,
          quantity: isSignalOnly ? 0 : pos.quantity,
          notionalUsd: isSignalOnly ? 0 : Number((mark * pos.quantity).toFixed(2)),
          feeUsd: isSignalOnly ? 0 : Number((mark * pos.quantity * 0.0005).toFixed(2)),
          pnlUsd: isSignalOnly ? 0 : effectivePnlUsd,
          outcome: effectivePnlUsd >= 0 ? ('WIN' as const) : ('LOSS' as const),
          reason: isSignalOnly ? 'Signal Cleared by User' : 'Manual Close by User',
          mode: cfg.mode,
          venue: isSignalOnly
            ? 'TELEGRAM_SIGNAL_ONLY'
            : cfg.mode === 'PAPER'
            ? 'ISOLATED_SCANNER_PAPER'
            : `${prev.separateApiKey.exchangeId.toUpperCase()}_${cfg.mode}`,
          positionId: pos.id,
          entryPrice: pos.entryPrice,
          tp1Price: pos.tp1Price,
          tp2Price: pos.tp2Price,
          tp3Price: pos.tp3Price,
          stopLossPrice: pos.stopLossPrice,
          leverage: pos.leverage,
          scanScore: pos.scanScore,
        },
        ...(prev.trades || []),
      ].slice(0, 1000),
      logs: [
        {
          id: `sc_manlog_${Date.now()}`,
          timestamp: nowIso,
          level: isSignalOnly ? ('INFO' as const) : pnlUsd >= 0 ? ('SUCCESS' as const) : ('WARN' as const),
          message: isSignalOnly
            ? `✖ Cleared active signal tracker for ${pos.symbol}.`
            : `🛑 Manual Close ${pos.symbol} @ $${mark.toLocaleString()} · Net ${pnlUsd >= 0 ? '+' : '-'}$${Math.abs(pnlUsd).toFixed(2)}`,
        },
        ...(prev.logs || []),
      ].slice(0, 80),
    }));
  };

  const handleBroadcastCandidateSignal = async (coin: ScannedCoinCandidate) => {
    const channelInviteLink = sanitizeChannelInviteLink(
      tgInviteLinkDraft || botState.telegramChannel?.channelInviteLink
    );
    const sig = buildManualCandidateTelegramSignal({
      candidate: coin,
      config: cfg,
      channelInviteLink,
    });
    const token = normalizeTelegramBotToken(
      tgTokenDraft || botState.telegramChannel?.botToken || defaultTelegramToken
    );
    const chatId = normalizeTelegramChatId(tgChannelIdDraft || botState.telegramChannel?.channelId);
    const useServerToken = !token.includes(':') && serverBotStatus.configured;

    if ((!token.includes(':') && !useServerToken) || !chatId) {
      setShowChannelPanel(true);
      setTgErrorMsg(
        isTa
          ? `Channel-க்கு அனுப்ப @${serverBotStatus.botUsername || 'Auvyq_Signal_Bot'}-ஐ Admin ஆக சேர்த்து "Auto-Detect Channel ID" அழுத்தவும்.`
          : `Add @${serverBotStatus.botUsername || 'Auvyq_Signal_Bot'} as Admin in your channel and click "Auto-Detect Channel ID" below.`
      );
      return;
    }

    setTgTesting(true);
    setTgErrorMsg(null);
    await ensureMorningGreetingBeforeScannerSignal(token, useServerToken, chatId);
    const res = await sendTelegramAlert({
      botToken: token,
      useServerScannerToken: useServerToken,
      chatId,
      message: sig.htmlMessage,
    });
    setTgTesting(false);

    if (res.success) {
      setTgStatusMsg(`✅ ${coin.symbol} ${sig.side} signal posted to Telegram Channel!`);
      setBotState((prev) => ({
        ...prev,
        signalsSentCount: (prev.signalsSentCount || 0) + 1,
        telegramChannel: {
          ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
          botToken: token,
          channelId: chatId,
          channelInviteLink,
        },
        logs: [
          {
            id: `tg_man_${Date.now()}`,
            timestamp: new Date().toISOString(),
            level: 'SUCCESS' as const,
            message: `📢 [MANUAL BROADCAST] ${sig.plainPreview}`,
          },
          ...(prev.logs || []),
        ].slice(0, 80),
      }));
    } else {
      setTgErrorMsg(res.error || 'Failed to post signal to Telegram Channel.');
    }
  };

  const handleCopyCandidateSignal = (coin: ScannedCoinCandidate) => {
    const channelInviteLink = sanitizeChannelInviteLink(
      tgInviteLinkDraft || botState.telegramChannel?.channelInviteLink
    );
    const sig = buildManualCandidateTelegramSignal({
      candidate: coin,
      config: cfg,
      channelInviteLink,
    });
    const plain = sig.htmlMessage.replace(/<[^>]+>/g, '');
    navigator.clipboard.writeText(plain);
    setCopiedPreviewId(coin.symbol);
    setTimeout(() => setCopiedPreviewId(null), 1800);
  };

  const handleCopyActiveSignal = () => {
    if (!botState.activePosition) return;
    const channelInviteLink = sanitizeChannelInviteLink(
      tgInviteLinkDraft || botState.telegramChannel?.channelInviteLink
    );
    const sig = formatScannerChannelSignalHtml({
      stage: 'ENTRY',
      position: botState.activePosition,
      config: cfg,
      channelInviteLink,
    });
    const plain = sig.htmlMessage.replace(/<[^>]+>/g, '');
    navigator.clipboard.writeText(plain);
    setCopiedPreviewId('__ACTIVE_SIGNAL__');
    setTimeout(() => setCopiedPreviewId(null), 1800);
  };

  const handleDetectChannelId = async () => {
    setTgErrorMsg(null);
    setTgStatusMsg(null);
    const token = normalizeTelegramBotToken(tgTokenDraft);
    setTgTokenDraft(token);
    const useServerToken = !token.includes(':') && serverBotStatus.configured;
    if (!token.includes(':') && !useServerToken) {
      setTgErrorMsg(
        isTa
          ? 'முதலில் @BotFather-ல் இருந்து Bot API Token (எ.கா. 123456:AAH...) ஒட்டவும்.'
          : 'Paste your @BotFather Bot Token (e.g. 123456789:AAH...) first.'
      );
      return;
    }

    const existingCandidateCid = normalizeTelegramChatId(
      tgChannelIdDraft || botState.telegramChannel?.channelId
    );
    setTgDetecting(true);
    const res = await detectTelegramChatIds(token, {
      useServerScannerToken: useServerToken,
      candidateChatId: existingCandidateCid,
    });
    setTgDetecting(false);

    if (res.botUsername) {
      setCustomBotUsername(res.botUsername);
    }

    if (!res.success) {
      setTgErrorMsg(res.error || 'Could not detect Telegram chats.');
      return;
    }

    const list = (res.chats || []).filter(
      (c) => c.type === 'channel' || c.type === 'supergroup'
    );
    setDetectedChats(res.chats || []);
    if (list.length === 0) {
      const resolvedBotName =
        res.botUsername ||
        customBotUsername ||
        (useServerToken ? serverBotStatus.botUsername : '') ||
        '';
      const botTargetLabel = resolvedBotName
        ? `@${resolvedBotName}`
        : isTa
        ? 'உங்கள் @BotFather Bot'
        : 'your @BotFather Bot';
      const adminHintTa = res.candidateChatError
        ? ` (${existingCandidateCid} சோதனை: ${botTargetLabel}-ஐ முதலில் உங்கள் Channel Administrators-இல் சேர்த்து Post Messages ON செய்யவும்.)`
        : '';
      const adminHintEn = res.candidateChatError
        ? ` (Checked ${existingCandidateCid}: make ${botTargetLabel} an Admin in your channel with Post Messages ON first.)`
        : '';

      setTgErrorMsg(
        isTa
          ? `Channel ID இன்னும் கிடைக்கவில்லை! 2 எளிய வழிகள்: (1) ${botTargetLabel}-ஐ உங்கள் சேனலில் Admin (Post Messages ON) ஆக்கி, சேனலில் இருந்து 1 மெசேஜை ${botTargetLabel}-க்கு Forward செய்து Auto-Detect அழுத்துங்கள். (2) அல்லது சேனலில் உள்ள ஒரு மெசேஜை Copy Link செய்து (t.me/c/...) Channel ID கட்டத்தில் ஒட்டுங்கள்!${adminHintTa}`
          : `No Channel found yet! 2 easy ways: (1) Make ${botTargetLabel} Admin (Post Messages ON) in your channel, forward 1 post from your channel to ${botTargetLabel}, then tap Auto-Detect. (2) Or Copy Link of any post in your channel (t.me/c/...) and paste it into the Channel ID box!${adminHintEn}`
      );
      return;
    }

    const preferred = list[0];
    setTgChannelIdDraft(preferred.chatId);
    setBotState((prev) => ({
      ...prev,
      telegramChannel: {
        ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
        enabled: true,
        botToken: token || prev.telegramChannel?.botToken || '',
        channelId: preferred.chatId,
        channelInviteLink: tgInviteLinkDraft.trim() || DEFAULT_SCANNER_CHANNEL_LINK,
      },
    }));
    setTgStatusMsg(
      `✅ Detected & Saved Channel: ${preferred.label} (${preferred.type}) · ID: ${preferred.chatId}`
    );
  };

  const handleSaveAndTestChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setTgErrorMsg(null);
    setTgStatusMsg(null);

    const typedToken = normalizeTelegramBotToken(tgTokenDraft);
    const useServerToken = !typedToken && serverBotStatus.configured;
    let finalToken = typedToken;
    let finalChatId = normalizeTelegramChatId(tgChannelIdDraft);

    // If user clicked Save & Send Test directly before running Auto-Detect, try Auto-Detect for channel/supergroup!
    if (!finalChatId && (typedToken.includes(':') || useServerToken)) {
      setTgDetecting(true);
      const autoRes = await detectTelegramChatIds(typedToken, {
        useServerScannerToken: useServerToken,
        candidateChatId: normalizeTelegramChatId(botState.telegramChannel?.channelId),
      });
      setTgDetecting(false);
      if (autoRes.botUsername) {
        setCustomBotUsername(autoRes.botUsername);
      }
      if (autoRes.success && autoRes.chats && autoRes.chats.length > 0) {
        setDetectedChats(autoRes.chats);
        const preferred = autoRes.chats.find(
          (c) => c.type === 'channel' || c.type === 'supergroup'
        );
        if (preferred) {
          finalChatId = preferred.chatId;
          setTgChannelIdDraft(finalChatId);
        }
      }
    }

    if (useServerToken) {
      if (!finalChatId) {
        const botHandle = `@${serverBotStatus.botUsername || 'Auvyq_Signal_Bot'}`;
        setTgErrorMsg(
          isTa
            ? `சேனல் ID இன்னும் கிடைக்கவில்லை! ${botHandle}-ஐ உங்கள் சேனலில் Administrator-ஆக சேர்த்து சேனலில் "hi" அனுப்பிவிட்டு மீண்டும் அழுத்தவும்.`
            : `Channel ID not detected yet! Add ${botHandle} as Administrator in your channel, post "hi" in the channel, and tap Auto-Detect Channel ID.`
        );
        return;
      }
      if (finalChatId.startsWith('http://') || finalChatId.startsWith('https://')) {
        setTgErrorMsg(
          isTa
            ? 'Channel ID இடத்தில் URL போடக் கூடாது. "Auto-Detect Channel ID" அழுத்தவும் அல்லது -100... எண் ID போடவும்.'
            : 'Channel ID cannot be a URL. Tap "Auto-Detect Channel ID" or enter your -100... numeric ID.'
        );
        return;
      }
    } else {
      const check = validateTelegramCredentials(tgTokenDraft, finalChatId, language);
      if (!check.valid) {
        setTgErrorMsg(check.error || 'Invalid Bot Token or Channel ID.');
        return;
      }
      finalToken = check.token;
      finalChatId = check.chatId;
      setTgTokenDraft(finalToken);
    }

    setTgChannelIdDraft(finalChatId);

    const sampleSignal = [
      `✅ <b>AUVYQ COIN SCANNER CHANNEL CONNECTED</b>`,
      `📢 <i>Mode: Signal Only (No Auto-Trade)</i>`,
      `──────────────────`,
      `🪙 Coin Scanner will broadcast live <b>TP1 · TP2 · TP3 · SL</b> setups directly to this channel automatically!`,
      `🔗 Channel: ${tgInviteLinkDraft.trim() || DEFAULT_SCANNER_CHANNEL_LINK}`,
    ].join('\n');

    setTgTesting(true);
    const res = await sendTelegramAlert({
      botToken: finalToken,
      useServerScannerToken: useServerToken,
      chatId: finalChatId,
      message: sampleSignal,
    });
    setTgTesting(false);

    setBotState((prev) => ({
      ...prev,
      telegramChannel: {
        ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
        enabled: true,
        botToken: finalToken,
        channelId: finalChatId,
        channelInviteLink: tgInviteLinkDraft.trim() || DEFAULT_SCANNER_CHANNEL_LINK,
      },
    }));

    if (res.success) {
      setTgStatusMsg(
        isTa
          ? `✅ சோதனை Signal வெற்றிகரமாக Channel-க்கு (${finalChatId}) அனுப்பப்பட்டது & சேமிக்கப்பட்டது!`
          : `✅ Connected & Test Signal sent to Channel (${finalChatId})!`
      );
    } else {
      setTgErrorMsg(
        res.error ||
          'Bot Token saved, but channel delivery failed. Make sure your bot is added as Admin in the channel.'
      );
    }
  };

  const handleBroadcastPnlReport = async () => {
    setTgErrorMsg(null);
    setTgStatusMsg(null);
    const curState = botState;
    const token = normalizeTelegramBotToken(tgTokenDraft || curState.telegramChannel?.botToken);
    const chatId = normalizeTelegramChatId(tgChannelIdDraft || curState.telegramChannel?.channelId);
    const useServerToken = !token.includes(':') && serverBotStatus.configured;

    if ((!token.includes(':') && !useServerToken) || !chatId) {
      setShowChannelPanel(true);
      setTgErrorMsg(
        isTa
          ? `Channel-க்கு PnL Report அனுப்ப @${serverBotStatus.botUsername || 'Auvyq_Signal_Bot'}-ஐ Admin ஆக சேர்த்து Channel ID அமைக்கவும்.`
          : `Connect your Telegram Channel ID first to broadcast the PnL Report.`
      );
      return;
    }

    const channelInviteLink = sanitizeChannelInviteLink(
      tgInviteLinkDraft || curState.telegramChannel?.channelInviteLink
    );
    const report = formatScannerPerformanceReportHtml({
      state: curState,
      channelInviteLink,
    });

    setTgTesting(true);
    const res = await sendTelegramAlert({
      botToken: token,
      useServerScannerToken: useServerToken,
      chatId,
      message: report.htmlMessage,
    });
    setTgTesting(false);

    if (res.success) {
      setTgStatusMsg(
        isTa
          ? '✅ Channel PnL & Accuracy Report வெற்றிகரமாக Telegram-க்கு அனுப்பப்பட்டது!'
          : '✅ Channel PnL & Accuracy Report posted to Telegram!'
      );
      setBotState((prev) => ({
        ...prev,
        logs: [
          {
            id: `tg_pnl_${Date.now()}`,
            timestamp: new Date().toISOString(),
            level: 'SUCCESS' as const,
            message: `📊 [TELEGRAM POSTED] ${report.plainPreview}`,
          },
          ...(prev.logs || []),
        ].slice(0, 80),
      }));
    } else {
      setTgErrorMsg(res.error || 'Failed to post PnL Report to Telegram Channel.');
    }
  };

  const handleSaveAndTestSeparateApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiErrorMsg(null);
    setApiStatusMsg(null);

    const trimmedKey = apiKeyDraft.trim();
    const trimmedSecret = apiSecretDraft.trim();
    if (trimmedKey.length < 16 || trimmedSecret.length < 16) {
      setApiErrorMsg('Valid API Key and Secret (16+ characters) are required.');
      return;
    }

    const candidateKey = {
      ...botState.separateApiKey,
      apiKey: trimmedKey,
      apiSecret: trimmedSecret,
      isTestnet: cfg.mode === 'TESTNET',
      marketType: cfg.marketType,
      isConnected: true,
    };

    setApiTesting(true);
    try {
      const account = await fetchRealExchangeAccount(candidateKey);
      const usdtBal =
        cfg.marketType === 'FUTURES'
          ? account.futuresUsdtTotal ?? account.usdtTotal
          : account.spotUsdtTotal ?? account.usdtTotal;
      setApiBalanceUsd(Number((usdtBal || 0).toFixed(2)));
      setApiStatusMsg(
        `Connected ${candidateKey.exchangeId.toUpperCase()} (${candidateKey.isTestnet ? 'TESTNET' : 'LIVE'}) · Balance: $${Number(usdtBal || 0).toFixed(2)} USDT`
      );
      setBotState((prev) => ({
        ...prev,
        separateApiKey: {
          ...candidateKey,
          lastValidated: new Date().toISOString(),
        },
      }));
    } catch (err: any) {
      setApiErrorMsg(err?.message || 'Exchange verification failed.');
    } finally {
      setApiTesting(false);
    }
  };

  const handleDisconnectSeparateApi = () => {
    setApiKeyDraft('');
    setApiSecretDraft('');
    setApiBalanceUsd(null);
    setApiStatusMsg(null);
    setApiErrorMsg(null);
    setBotState((prev) => ({
      ...prev,
      status:
        prev.config.mode === 'TESTNET' || prev.config.mode === 'LIVE' ? 'PAUSED' : prev.status,
      separateApiKey: {
        ...prev.separateApiKey,
        apiKey: '',
        apiSecret: '',
        isConnected: false,
      },
    }));
  };

  const handleResetIsolatedPaper = () => {
    const fresh = createDefaultScannerSingleBotState();
    setBotState((prev) => ({
      ...prev,
      status: 'IDLE',
      paperBalanceUsd: fresh.paperBalanceUsd,
      initialPaperBalanceUsd: fresh.initialPaperBalanceUsd,
      realizedPnlUsd: 0,
      winCount: 0,
      lossCount: 0,
      signalsSentCount: 0,
      activePosition: null,
      trackedSignals: [],
      trades: [],
      logs: [],
    }));
  };

  const updateConfig = (patch: Partial<ScannerSingleBotState['config']>) => {
    setBotState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        ...patch,
      },
    }));
  };

  const updateTelegramConfig = (patch: Partial<ScannerSingleBotState['telegramChannel']>) => {
    setBotState((prev) => ({
      ...prev,
      telegramChannel: {
        ...(prev.telegramChannel || createDefaultTelegramChannelConfig()),
        ...patch,
      },
    }));
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
              <Radar className="w-4 h-4" />
              {isTa ? 'தனி COIN SCANNER SIGNAL BOT' : 'ISOLATED COIN SCANNER SIGNAL BOT'}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-emerald-300 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>
                {isSignalOnly
                  ? isTa
                    ? 'Signal Only (Trade செய்யாது) · Telegram Channel'
                    : 'Signal Only Mode (No Trade) · Telegram Channel'
                  : isTa
                  ? 'தனி மெனு · தனி API Key'
                  : '100% Isolated · Separate Bot'}
              </span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Coin Scanner → Telegram Channel Signal Bot
          </h1>
          <p className="text-xs text-slate-400 font-mono">
            {isSignalOnly
              ? isTa
                ? 'நாணயங்களை ஸ்கேன் செய்து TP1, TP2, TP3 & SL சிக்னல்களை உங்கள் Telegram Channel-க்கு மட்டும் அனுப்பும் (Trade எடுக்காது).'
                : 'Scans live exchange coins and broadcasts TP1, TP2, TP3 & Stop-Loss setups directly to your Telegram Channel — zero trades executed.'
              : isTa
              ? 'நேரடி Market Scanner மூலம் சிறந்த நாணயத்தைத் தேர்ந்தெடுத்து ஒரு நேரத்தில் 1 Trade மட்டும் இயக்கும் தனி பாட்.'
              : 'Scans live exchange coins and executes 1 isolated trade at a time with TP1, TP2, TP3 & SL.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowChannelPanel((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold border transition-colors flex items-center gap-1.5 cursor-pointer ${
              isTelegramChannelReady
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {isTelegramChannelReady
                ? isTa
                  ? 'Channel இணைக்கப்பட்டது'
                  : 'Telegram Channel Ready'
                : isTa
                ? 'Channel Setup (இணைக்க)'
                : 'Channel Setup'}
            </span>
          </button>

          {isTelegramChannelReady && (
            <button
              type="button"
              disabled={tgTesting}
              onClick={() => void handleBroadcastPnlReport()}
              title={
                isTa
                  ? 'மொத்த Win Rate & PnL Summary-ஐ Telegram Channel-க்கு அனுப்பு'
                  : 'Post full Win Rate & PnL Summary report to your Telegram Channel'
              }
              className="px-3 py-2 rounded-xl text-xs font-mono font-bold border bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{tgTesting ? '...' : isTa ? 'PnL Report அனுப்பு' : 'Post PnL Report'}</span>
            </button>
          )}

          {!isSignalOnly && (
            <button
              type="button"
              onClick={() => setShowApiPanel((v) => !v)}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                hasRealExchangeCredentials(botState.separateApiKey)
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-cyan-500/50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {hasRealExchangeCredentials(botState.separateApiKey)
                  ? `${botState.separateApiKey.exchangeId.toUpperCase()} API Connected`
                  : isTa
                  ? 'தனி API Key'
                  : 'Separate API Key'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleRun}
            className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow ${
              botState.status === 'RUNNING'
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {botState.status === 'RUNNING' ? (
              <>
                <Pause className="w-4 h-4" />
                <span>{isTa ? 'பாட்டை நிறுத்து' : 'Pause Scanner Bot'}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>
                  {isSignalOnly
                    ? isTa
                      ? 'Signal Bot தொடங்கு'
                      : 'Start Channel Signals'
                    : isTa
                    ? 'Single Bot தொடங்கு'
                    : 'Start Single Bot'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleResetIsolatedPaper}
            className="px-3 py-2 rounded-xl text-xs font-mono font-bold bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 transition-colors flex items-center gap-1 cursor-pointer"
            title="Reset only this isolated Coin Scanner Bot history"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Telegram Delivery Health Warning Banner */}
      {showTgDeliveryWarning && (
        <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-mono font-bold text-amber-300">
                {isTa
                  ? '⚠️ Telegram Channel அலர்ட் அனுப்ப முடியவில்லை — உடனடி கவனம் தேவை'
                  : '⚠️ Telegram Channel Alert Delivery Blocked'}
              </div>
              <p className="text-[11px] font-mono text-slate-200 break-words">
                {!effectiveTgToken.includes(':') && serverBotStatus.error
                  ? isTa
                    ? `Server Telegram Bot Token தவறானது/நிறுத்தப்பட்டது (${serverBotStatus.error}). Channel Setup-ஐத் திறந்து @BotFather-ல் இருந்து உங்கள் Bot Token-ஐ ஒட்டி Save செய்யுங்கள்.`
                    : `Server Telegram Bot Token was rejected (${serverBotStatus.error}). Open Channel Setup and paste your own @BotFather Bot Token to resume alerts.`
                  : hasRecentTgError
                  ? accounting.latestTelegramMessage
                  : isTa
                  ? 'Telegram Channel-க்கு alerts அனுப்ப Channel Setup-ல் Bot Token & Channel ID இணைக்கவும்.'
                  : 'Connect your @BotFather Bot Token and Channel ID in Channel Setup to enable auto-posting.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowChannelPanel(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-mono font-bold shrink-0 cursor-pointer"
            >
              {isTa ? 'Channel Setup திறக்க' : 'Fix in Channel Setup'}
            </button>
            <button
              type="button"
              onClick={() => setDismissedTgWarning(true)}
              className="px-2.5 py-2 rounded-xl bg-amber-900/40 hover:bg-amber-900 text-amber-200 text-xs font-mono font-bold shrink-0 cursor-pointer"
              title="Dismiss warning"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Mode Selector + KPI Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <span className="text-[11px] font-mono text-slate-400 block">
            {isTa ? 'இயங்கும் முறை (தனி)' : 'BOT ACTION MODE'}
          </span>
          <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(
              [
                { id: 'SIGNAL_ONLY', label: 'SIGNAL ONLY' },
                { id: 'PAPER', label: 'PAPER TRADE' },
                { id: 'TESTNET', label: 'TESTNET' },
                { id: 'LIVE', label: 'LIVE' },
              ] as Array<{ id: ScannerBotMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateConfig({ mode: m.id })}
                className={`py-1.5 px-1.5 rounded-md text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                  cfg.mode === m.id
                    ? m.id === 'SIGNAL_ONLY'
                      ? 'bg-cyan-500 text-slate-950'
                      : m.id === 'LIVE'
                      ? 'bg-amber-500 text-slate-950'
                      : m.id === 'TESTNET'
                      ? 'bg-violet-500 text-white'
                      : 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-cyan-300 block">
            {isSignalOnly
              ? isTa
                ? '📢 Signal மட்டும் (Trade இல்லை)'
                : '📢 Broadcasts to Channel · No Trades'
              : cfg.mode === 'PAPER'
              ? `Paper Wallet: $${botState.paperBalanceUsd.toFixed(2)}`
              : apiBalanceUsd !== null
              ? `API Wallet: $${apiBalanceUsd.toFixed(2)} USDT`
              : hasRealExchangeCredentials(botState.separateApiKey)
              ? `${botState.separateApiKey.exchangeId.toUpperCase()} Ready`
              : 'Separate API key needed'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="text-[11px] font-mono text-slate-400">
            {isSignalOnly
              ? isTa
                ? 'சிக்னல்கள் & முழு கணக்கு'
                : 'SIGNALS & OUTCOME BREAKDOWN'
              : isTa
              ? 'நிகர லாபம் (தனி பாட்)'
              : 'ISOLATED REALIZED PNL'}
          </span>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums ${
              isSignalOnly
                ? 'text-cyan-400'
                : botState.realizedPnlUsd >= 0
                ? 'text-emerald-400'
                : 'text-red-400'
            }`}
          >
            {isSignalOnly
              ? `${accounting.entryCount} Entry (${botState.signalsSentCount || 0} Alerts)`
              : `${botState.realizedPnlUsd >= 0 ? '+' : '-'}$${Math.abs(botState.realizedPnlUsd).toFixed(2)}`}
          </div>
          <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {botState.winCount} TP
            </span>
            <span className="text-red-400 inline-flex items-center gap-1">
              <XCircle className="w-3 h-3" /> {accounting.slCount} SL
            </span>
            {accounting.beSlCount > 0 && (
              <span className="text-amber-300">{accounting.beSlCount} BE-SL</span>
            )}
            <span className="text-cyan-300">{accounting.openWatchCount} Open</span>
            {accounting.expiredCount > 0 && (
              <span className="text-slate-400">{accounting.expiredCount} Exp</span>
            )}
            <span>({winRate.toFixed(0)}%)</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="text-[11px] font-mono text-slate-400">
            {isTa ? 'தற்போதைய நிலை' : 'SCANNER STATUS'}
          </span>
          <div className="text-lg font-extrabold font-mono text-white flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                botState.status === 'RUNNING' ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
              }`}
            />
            <span>{botState.status}</span>
          </div>
          <span className="text-[11px] font-mono text-cyan-300 truncate">
            {botState.activePosition
              ? `Tracking: ${botState.activePosition.symbol} (${botState.activePosition.side})`
              : cfg.autoPickTopCoin
              ? 'Auto-Pick Top #1 Scanned Coin'
              : `Locked to ${cfg.selectedSymbol}`}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="text-[11px] font-mono text-slate-400">
            {isSignalOnly
              ? isTa
                ? 'Telegram சேனல் நிலை'
                : 'TELEGRAM CHANNEL LINK'
              : isTa
              ? 'திறந்த வர்த்தக PnL'
              : 'OPEN TRADE UNREALIZED'}
          </span>
          {isSignalOnly ? (
            <>
              <div className="text-sm font-extrabold font-mono text-emerald-400 truncate">
                {isTelegramChannelReady ? `CONNECTED (${effectiveTgChannelId})` : 'CHANNEL SETUP NEEDED'}
              </div>
              <a
                href={sanitizeExternalHttpUrl(tgInviteLinkDraft) || DEFAULT_SCANNER_CHANNEL_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 truncate"
              >
                <span className="truncate">{sanitizeExternalHttpUrl(tgInviteLinkDraft) || DEFAULT_SCANNER_CHANNEL_LINK}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </>
          ) : (
            <>
              <div
                className={`text-2xl font-extrabold font-mono tabular-nums ${
                  liveUnrealized.pnlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {botState.activePosition
                  ? `${liveUnrealized.pnlUsd >= 0 ? '+' : '-'}$${Math.abs(liveUnrealized.pnlUsd).toFixed(2)}`
                  : '$0.00'}
              </div>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {botState.activePosition
                  ? `ROI ${liveUnrealized.roiPct >= 0 ? '+' : ''}${liveUnrealized.roiPct.toFixed(2)}%`
                  : 'Waiting for entry signal'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Dedicated Telegram Channel Broadcast Setup Panel */}
      {showChannelPanel && (
        <form
          onSubmit={handleSaveAndTestChannel}
          className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 space-y-4 shadow-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2 font-mono">
                <Radio className="w-4 h-4 text-cyan-400" />
                <span>
                  {isTa
                    ? 'Telegram Channel சிக்னல் அமைப்பு (Trade செய்யாது · Signal மட்டும்)'
                    : 'Telegram Channel Signal Setup (Zero Trade · Channel Broadcast)'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isTa
                  ? `உங்கள் Telegram Channel (${tgInviteLinkDraft || DEFAULT_SCANNER_CHANNEL_LINK})-க்கு நேரடியாக TP1, TP2, TP3 & SL சிக்னல்களை அனுப்ப:`
                  : 'Broadcasts live Coin Scanner Entry + TP1/TP2/TP3/SL hits directly to your Telegram Channel:'}
              </p>
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono cursor-pointer">
              <span className={tgConfig.enabled ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                {tgConfig.enabled ? 'AUTO-POST ON' : 'PAUSED'}
              </span>
              <input
                type="checkbox"
                checked={tgConfig.enabled}
                onChange={(e) => updateTelegramConfig({ enabled: e.target.checked })}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>
          </div>

          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-300 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-cyan-300">
                {isTa
                  ? 'Private Channel இணைப்பதற்கான படிகள்:'
                  : 'Steps to connect your Telegram Channel:'}
              </div>
              {(customBotUsername || (serverBotStatus.configured && serverBotStatus.botUsername)) && (
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[10px] font-bold">
                    ✅ Bot Active (@{customBotUsername || serverBotStatus.botUsername})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`@${customBotUsername || serverBotStatus.botUsername}`);
                      setCopiedBotHandle(true);
                      setTimeout(() => setCopiedBotHandle(false), 1800);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-mono text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    {copiedBotHandle ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedBotHandle ? 'Copied!' : 'Copy @Bot'}</span>
                  </button>
                </div>
              )}
            </div>
            <p className="text-slate-400 leading-relaxed">
              {(() => {
                const activeHandle = customBotUsername
                  ? `@${customBotUsername}`
                  : serverBotStatus.configured && serverBotStatus.botUsername
                  ? `@${serverBotStatus.botUsername}`
                  : null;
                if (isTa) {
                  return activeHandle
                    ? `1) உங்கள் Telegram Channel -> Info -> Administrators -> Add Admin வழியாக ${activeHandle}-ஐ Admin ஆக்குங்கள் (Post Messages ON). 2) Channel ID (-100...) ஏற்கனவே கீழே இருந்தால் நேரடியாக "Save & Send Test" அழுத்துங்கள் — அல்லது சேனலில் இருந்து 1 போஸ்ட்டை ${activeHandle}-க்கு Forward செய்து Auto-Detect அழுத்துங்கள் (அல்லது t.me/c/... Link ஒட்டுங்கள்).`
                    : '1) @BotFather-ல் இருந்து உங்கள் Bot Token-ஐக் கீழே ஒட்டி, அந்த Bot-ஐ உங்கள் Telegram Channel -> Info -> Administrators -> Add Admin (Post Messages ON) வழியாக Admin ஆக்குங்கள். 2) Channel ID (-100...) கீழே இருந்தால் "Save & Send Test" அழுத்துங்கள், அல்லது சேனல் போஸ்ட்டை Copy Link (t.me/c/...) செய்து ஒட்டுங்கள்.';
                }
                return activeHandle
                  ? `1) Open Channel -> Administrators -> Add Admin and add ${activeHandle} with Post Messages ON. 2) If your Channel ID (-100...) is already filled below, click "Save & Send Test" right away — or forward 1 channel post to ${activeHandle} and tap Auto-Detect (or paste a t.me/c/... post link).`
                  : '1) Paste your @BotFather Bot Token below and add that bot to your Telegram Channel -> Administrators -> Add Admin (Post Messages ON). 2) If Channel ID (-100...) is already filled below, tap "Save & Send Test", or paste any channel post Copy Link (t.me/c/...).';
              })()}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Channel Invite Link</label>
              <input
                type="text"
                value={tgInviteLinkDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setTgInviteLinkDraft(val);
                  updateTelegramConfig({
                    channelInviteLink: val.trim()
                      ? sanitizeChannelInviteLink(val)
                      : DEFAULT_SCANNER_CHANNEL_LINK,
                  });
                }}
                placeholder="https://t.me/+py-3ipqIm4hhOWY1"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-cyan-300"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] text-slate-400">
                  Telegram Bot Token (@BotFather)
                </label>
                <div className="flex items-center gap-2">
                  {normalizeTelegramBotToken(tgTokenDraft || tgConfig.botToken).includes(':') ? (
                    <>
                      <span className="text-[10px] text-emerald-400 font-bold">
                        Saved
                      </span>
                      {serverBotStatus.configured ? (
                        <button
                          type="button"
                          onClick={() => {
                            tokenEditedByUserRef.current = false;
                            setTgTokenDraft('');
                            updateTelegramConfig({ botToken: '' });
                          }}
                          className="text-[10px] text-amber-300 underline cursor-pointer"
                        >
                          Use @Auvyq_Signal_Bot
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            tokenEditedByUserRef.current = false;
                            setTgTokenDraft('');
                            updateTelegramConfig({ botToken: '' });
                          }}
                          className="text-[10px] text-slate-400 hover:text-rose-300 underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </>
                  ) : serverBotStatus.configured ? (
                    <span className="text-[10px] text-emerald-400 font-bold">
                      Server Secured
                    </span>
                  ) : normalizeTelegramBotToken(defaultTelegramToken).includes(':') ? (
                    <button
                      type="button"
                      onClick={() => {
                        const tok = normalizeTelegramBotToken(defaultTelegramToken);
                        if (!tok) return;
                        tokenEditedByUserRef.current = false;
                        setTgTokenDraft(tok);
                        updateTelegramConfig({ botToken: tok });
                      }}
                      className="text-[10px] text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                    >
                      Use Settings Token
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="relative">
                <input
                  type={showTgToken ? 'text' : 'password'}
                  name="scanner-telegram-bot-token"
                  autoComplete="new-password"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  data-lpignore="true"
                  value={tgTokenDraft}
                  onFocus={() => {
                    isTokenFocusedRef.current = true;
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    tokenEditedByUserRef.current = true;
                    setTgTokenDraft(val);
                    const normalized = normalizeTelegramBotToken(val);
                    if (normalized.includes(':')) {
                      updateTelegramConfig({ botToken: normalized });
                    }
                  }}
                  onBlur={() => {
                    isTokenFocusedRef.current = false;
                    const normalized = normalizeTelegramBotToken(tgTokenDraft);
                    if (normalized.includes(':')) {
                      if (normalized !== tgTokenDraft) setTgTokenDraft(normalized);
                      updateTelegramConfig({ botToken: normalized });
                      tokenEditedByUserRef.current = false;
                    } else if (
                      tokenEditedByUserRef.current &&
                      tgTokenDraft.trim() === ''
                    ) {
                      updateTelegramConfig({ botToken: '' });
                      tokenEditedByUserRef.current = false;
                    }
                  }}
                  placeholder={
                    serverBotStatus.configured
                      ? `Using Server Bot (@${serverBotStatus.botUsername || 'Auvyq_Signal_Bot'})`
                      : '123456789:AAH...'
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-3 pr-9 py-2 text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowTgToken((v) => !v)}
                  title={showTgToken ? 'Hide Bot Token' : 'Show Bot Token'}
                  aria-label={showTgToken ? 'Hide Bot Token' : 'Show Bot Token'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 cursor-pointer"
                >
                  {showTgToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Channel ID (-100... or t.me/c/... link)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={tgChannelIdDraft}
                  onChange={(e) => {
                    const nextCid = normalizeTelegramChatId(e.target.value);
                    setTgChannelIdDraft(nextCid);
                    if (/^(-?\d{5,}|@[A-Za-z0-9_]{4,})$/.test(nextCid)) {
                      updateTelegramConfig({ channelId: nextCid });
                    }
                  }}
                  onBlur={() => {
                    const nextCid = normalizeTelegramChatId(tgChannelIdDraft);
                    if (nextCid !== tgChannelIdDraft) setTgChannelIdDraft(nextCid);
                    if (nextCid) {
                      updateTelegramConfig({ channelId: nextCid });
                    }
                  }}
                  placeholder="-100... or https://t.me/c/..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                />
                <button
                  type="button"
                  disabled={tgDetecting}
                  onClick={() => void handleDetectChannelId()}
                  className="shrink-0 px-3 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{tgDetecting ? 'Detecting...' : 'Auto-Detect'}</span>
                </button>
              </div>
            </div>
          </div>

          {detectedChats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="text-slate-400">Detected Chats:</span>
              {detectedChats.map((c) => (
                <button
                  key={c.chatId}
                  type="button"
                  onClick={() => {
                    setTgChannelIdDraft(c.chatId);
                    updateTelegramConfig({ channelId: c.chatId });
                  }}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    tgChannelIdDraft === c.chatId
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300 font-bold'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {c.label} [{c.type}] ({c.chatId})
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tgConfig.sendEntrySignals}
                onChange={(e) => updateTelegramConfig({ sendEntrySignals: e.target.checked })}
                className="accent-cyan-500"
              />
              <span className="text-slate-200">
                {isTa
                  ? 'புதிய Entry + TP1/TP2/TP3/SL Signal அனுப்பு'
                  : 'Send New Signal (Entry + TP1/TP2/TP3/SL)'}
              </span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tgConfig.sendTpSlUpdates}
                onChange={(e) => updateTelegramConfig({ sendTpSlUpdates: e.target.checked })}
                className="accent-cyan-500"
              />
              <span className="text-slate-200">
                {isTa
                  ? 'TP1 / TP2 / TP3 / SL எட்டும்போது Follow-Up அனுப்பு'
                  : 'Send Live TP1 / TP2 / TP3 / SL Hit Follow-Ups'}
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono">
              {tgStatusMsg && <span className="text-emerald-400">{tgStatusMsg}</span>}
              {tgErrorMsg && <span className="text-red-400">{tgErrorMsg}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={tgTesting}
                onClick={() => void handleBroadcastPnlReport()}
                className="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 disabled:opacity-60 text-emerald-300 font-mono font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{isTa ? 'PnL Report அனுப்பு' : 'Post PnL Report Now'}</span>
              </button>
              <button
                type="submit"
                disabled={tgTesting}
                className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-mono font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{tgTesting ? 'Sending Test...' : 'Save & Send Test Signal to Channel'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Isolated Separate API Key Panel (only relevant for TESTNET / LIVE trading modes) */}
      {showApiPanel && !isSignalOnly && (
        <form
          onSubmit={handleSaveAndTestSeparateApi}
          className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 space-y-4 shadow-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2 font-mono">
                <PlugZap className="w-4 h-4 text-cyan-400" />
                <span>
                  {isTa
                    ? 'இந்த பாட்டுக்கு மட்டுமான தனி API Key அமைப்பு'
                    : 'Dedicated Separate Exchange API Key (Isolated From Main Settings)'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isTa
                  ? 'இங்கே கொடுக்கும் API Key இந்த Coin Scanner Single Bot-க்கு மட்டுமே பயன்படுத்தப்படும்; Main Settings API Keys-ஐ மாற்றாது.'
                  : 'Stored exclusively for this Coin Scanner Single Bot. Never modifies or shares credentials with your main bots.'}
              </p>
            </div>
            {hasRealExchangeCredentials(botState.separateApiKey) && (
              <button
                type="button"
                onClick={handleDisconnectSeparateApi}
                className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/30 text-xs font-mono cursor-pointer"
              >
                Disconnect Key
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Exchange</label>
              <select
                value={botState.separateApiKey.exchangeId}
                onChange={(e) =>
                  setBotState((prev) => ({
                    ...prev,
                    separateApiKey: {
                      ...prev.separateApiKey,
                      exchangeId: e.target.value as ExchangeKeyConfig['exchangeId'],
                    },
                  }))
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
              >
                <option value="binance">Binance</option>
                <option value="bybit">Bybit</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Environment</label>
              <select
                value={cfg.mode === 'LIVE' ? 'LIVE' : 'TESTNET'}
                onChange={(e) =>
                  updateConfig({ mode: e.target.value === 'LIVE' ? 'LIVE' : 'TESTNET' })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
              >
                <option value="TESTNET">TESTNET (Demo API)</option>
                <option value="LIVE">LIVE (Real Money API)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Separate API Key
              </label>
              <input
                type="text"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="Paste dedicated API key..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Separate API Secret
              </label>
              <input
                type="password"
                value={apiSecretDraft}
                onChange={(e) => setApiSecretDraft(e.target.value)}
                placeholder="Paste dedicated API secret..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono">
              {apiStatusMsg && <span className="text-emerald-400">{apiStatusMsg}</span>}
              {apiErrorMsg && <span className="text-red-400">{apiErrorMsg}</span>}
              {!apiStatusMsg && !apiErrorMsg && hasRealExchangeCredentials(botState.separateApiKey) && (
                <span className="text-slate-300">
                  Saved Key: {maskApiKeyForDisplay(botState.separateApiKey.apiKey)}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={apiTesting}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-mono font-bold text-xs cursor-pointer"
            >
              {apiTesting ? 'Verifying...' : 'Save & Test Separate API'}
            </button>
          </div>
        </form>
      )}

      {/* Main 2-Column Body: Coin Scanner + Signal / TP1/TP2/TP3/SL Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Live Coin Scanner with 1-Click Broadcast Signal */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2 font-mono">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>{isTa ? 'நேரடி Coin Scanner' : 'Live Coin Scanner'}</span>
              </h2>
              <span className="text-[10px] font-mono text-slate-400">
                Source: {scannerSource} ({candidates.length} coins)
              </span>
            </div>
            <button
              type="button"
              onClick={() => void runLiveScan()}
              disabled={isScanning}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? 'Scanning...' : 'Scan Coins'}</span>
            </button>
          </div>

          <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
            {candidates.map((coin, idx) => {
              const isSelected = !cfg.autoPickTopCoin && cfg.selectedSymbol === coin.symbol;
              const isOpenNow = botState.activePosition?.symbol === coin.symbol;
              return (
                <div
                  key={coin.symbol}
                  onClick={() =>
                    updateConfig({
                      selectedSymbol: coin.symbol,
                      autoPickTopCoin: false,
                    })
                  }
                  className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                    isOpenNow
                      ? 'bg-emerald-950/30 border-emerald-500/50'
                      : isSelected
                      ? 'bg-cyan-950/30 border-cyan-500/50'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="text-slate-500">#{idx + 1}</span>
                        <span className="font-bold text-white">{coin.symbol}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            coin.recommendedSide === 'SHORT'
                              ? 'bg-red-500/15 text-red-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {coin.recommendedSide}
                        </span>
                        {isOpenNow && (
                          <span className="text-[10px] text-emerald-400 font-bold">● TRACKING</span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {coin.reason}
                      </div>
                    </div>

                    <div className="text-right font-mono shrink-0">
                      <div className="text-xs font-bold text-white tabular-nums">
                        ${coin.price.toLocaleString()}
                      </div>
                      <div className="flex items-center justify-end gap-2 text-[10px] tabular-nums">
                        <span className={coin.change24h >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                          {coin.change24h >= 0 ? '+' : ''}
                          {coin.change24h.toFixed(2)}%
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold">
                          {coin.score}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Direct 1-click Signal Actions */}
                  <div
                    className="flex items-center justify-end gap-2 pt-1 border-t border-slate-800/70"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleCopyCandidateSignal(coin)}
                      className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedPreviewId === coin.symbol ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Signal</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={tgTesting}
                      onClick={() => void handleBroadcastCandidateSignal(coin)}
                      className="px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      <span>{isTa ? 'Channel-க்கு அனுப்பு' : 'Send to Channel'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Tracked Signal + TP1/TP2/TP3/SL Config */}
        <div className="lg:col-span-7 space-y-5">
          {/* Active Signal / Trade Monitor */}
          {botState.activePosition && (
            <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono">
                  {botState.activePosition.side === 'LONG' ? (
                    <TrendingUp className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <TrendingDown className="w-5 h-5 text-red-400" />
                  )}
                  <span className="text-base font-extrabold text-white">
                    {botState.activePosition.symbol}
                  </span>
                  <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300">
                    {botState.activePosition.leverage}x {botState.activePosition.side}
                  </span>
                  <span className="text-xs text-cyan-300">
                    {isSignalOnly
                      ? '(CHANNEL SIGNAL TRACKING · NO TRADE)'
                      : `(${botState.activePosition.marketType})`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyActiveSignal}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedPreviewId === '__ACTIVE_SIGNAL__' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        {isTa ? 'Copied + Link' : 'Copied + Link'}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        {isTa ? 'Signal + Link Copy' : 'Copy Signal + Link'}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleManualClosePosition}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-bold cursor-pointer"
                  >
                    {isSignalOnly
                      ? isTa
                        ? 'Signal நீக்கு'
                        : 'Clear Signal'
                      : isTa
                      ? 'இப்போது மூடு'
                      : 'Close Trade Now'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">SIGNAL ENTRY</span>
                  <span className="font-bold text-white">
                    {fmtScannerPx(botState.activePosition.entryPrice)}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">LIVE PRICE</span>
                  <span className="font-bold text-cyan-300">
                    {fmtScannerPx(activeMarkPrice)}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">
                    {isSignalOnly ? 'SCANNER SCORE' : 'QTY / MARGIN'}
                  </span>
                  <span className="font-bold text-slate-200">
                    {isSignalOnly
                      ? `${botState.activePosition.scanScore}/100`
                      : `${botState.activePosition.quantity} · $${botState.activePosition.marginUsed}`}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">
                    {isSignalOnly ? 'EST. SIGNAL MOVE' : 'UNREALIZED PNL'}
                  </span>
                  <span
                    className={`font-bold ${
                      liveUnrealized.roiPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {isSignalOnly
                      ? `${liveUnrealized.roiPct >= 0 ? '+' : ''}${liveUnrealized.roiPct.toFixed(2)}% ROI`
                      : `${liveUnrealized.pnlUsd >= 0 ? '+' : '-'}$${Math.abs(liveUnrealized.pnlUsd).toFixed(2)}`}
                  </span>
                </div>
              </div>

              {/* TP1 · TP2 · TP3 · SL Targets Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
                <div
                  className={`p-2.5 rounded-lg border ${
                    botState.activePosition.tp1Hit
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-200'
                  }`}
                >
                  <span className="text-[10px] block opacity-80">
                    TP1 (+{cfg.tp1Percent}%) {botState.activePosition.tp1Hit ? '✓ HIT' : ''}
                  </span>
                  <span className="font-bold">{fmtScannerPx(botState.activePosition.tp1Price)}</span>
                </div>
                <div
                  className={`p-2.5 rounded-lg border ${
                    botState.activePosition.tp2Hit
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-200'
                  }`}
                >
                  <span className="text-[10px] block opacity-80">
                    TP2 (+{cfg.tp2Percent}%) {botState.activePosition.tp2Hit ? '✓ HIT' : ''}
                  </span>
                  <span className="font-bold">{fmtScannerPx(botState.activePosition.tp2Price)}</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-slate-950 border-slate-800 text-cyan-300">
                  <span className="text-[10px] block text-slate-400">
                    TP3 (+{cfg.tp3Percent}%)
                  </span>
                  <span className="font-bold">{fmtScannerPx(botState.activePosition.tp3Price)}</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-rose-950/30 border-rose-500/40 text-rose-300">
                  <span className="text-[10px] block">
                    SL {botState.activePosition.tp2Hit ? '(TP1 LOCKED)' : botState.activePosition.tp1Hit ? '(BREAKEVEN)' : `(-${cfg.stopLossPercent}%)`}
                  </span>
                  <span className="font-bold">{fmtScannerPx(botState.activePosition.stopLossPrice)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Rotated / Multi-Level Background Tracked Signals (up to 30 open for 72h for TP1/TP2/TP3/SL) */}
          {(botState.trackedSignals || []).length > 0 && (
            <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                <span className="font-bold text-cyan-300">
                  {isTa
                    ? `🎯 திறந்திருக்கும் சிக்னல்கள் · TP1/TP2/TP3/SL கண்காணிப்பு (${botState.trackedSignals!.length})`
                    : `🎯 Open Signal Watch · Auto TP1/TP2/TP3/SL Alerts (${botState.trackedSignals!.length})`}
                </span>
                <span className="text-[11px] text-slate-400">
                  {isTa ? '72 மணி நேரக் கண்காணிப்பு' : 'Tracked 72h · up to 30 open'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                {botState.trackedSignals!.map((ts) => {
                  const tk = tickers.find((t) => t.symbol === ts.symbol);
                  const cd = candidates.find((c) => c.symbol === ts.symbol);
                  const mark = (tk && tk.price > 0 ? tk.price : cd && cd.price > 0 ? cd.price : ts.entryPrice);
                  const { roiPct } = computeScannerPositionUnrealizedPnl(ts, mark);
                  const nextLabel = !ts.tp1Hit
                    ? `TP1 ${fmtScannerPx(ts.tp1Price)}`
                    : !ts.tp2Hit
                    ? `TP2 ${fmtScannerPx(ts.tp2Price)}`
                    : `TP3 ${fmtScannerPx(ts.tp3Price)}`;
                  return (
                    <div
                      key={ts.id}
                      className="flex flex-col gap-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-white truncate">{ts.symbol}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                            {ts.side}
                          </span>
                          {ts.tp1Hit && (
                            <span className="text-[10px] text-emerald-400 font-bold">
                              {ts.tp2Hit ? 'TP2✓' : 'TP1✓'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[11px] font-bold ${roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {roiPct >= 0 ? '+' : ''}{roiPct.toFixed(1)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDismissTrackedSignal(ts)}
                            title={isTa ? 'இந்த Signal கண்காணிப்பை நிறுத்து' : 'Dismiss watch'}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer text-[11px] px-1"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>Entry {fmtScannerPx(ts.entryPrice)} · SL {fmtScannerPx(ts.stopLossPrice)}</span>
                        <span className="text-emerald-300">Next: {nextLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TP1 / TP2 / TP3 / SL Configuration Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2 font-mono">
                <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
                <span>
                  {isTa
                    ? 'Signal அமைப்பு (TP1 · TP2 · TP3 · SL)'
                    : 'Signal TP1 · TP2 · TP3 · SL Settings'}
                </span>
              </h2>
              <span className="text-[11px] font-mono text-slate-400">
                {cfg.autoPickTopCoin
                  ? isTa
                    ? 'தானியங்கி சிறந்த Coin தேர்வு ON'
                    : 'Auto-Pick #1 Scanned Coin: ON'
                  : `Selected Coin: ${cfg.selectedSymbol}`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Market</label>
                <select
                  value={cfg.marketType}
                  onChange={(e) => {
                    const nextMarket = e.target.value === 'SPOT' ? 'SPOT' : 'FUTURES';
                    updateConfig({
                      marketType: nextMarket,
                      leverage: nextMarket === 'SPOT' ? 1 : Math.max(2, cfg.leverage),
                    });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white"
                >
                  <option value="FUTURES">FUTURES (LONG / SHORT)</option>
                  <option value="SPOT">SPOT (BUY ONLY)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Direction</label>
                <select
                  value={cfg.marketType === 'SPOT' ? 'LONG' : cfg.sidePreference}
                  disabled={cfg.marketType === 'SPOT'}
                  onChange={(e) =>
                    updateConfig({
                      sidePreference: e.target.value as ScannerSingleBotState['config']['sidePreference'],
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white disabled:opacity-50"
                >
                  <option value="AUTO">AUTO (Scanner Bias)</option>
                  <option value="LONG">LONG Only</option>
                  <option value="SHORT">SHORT Only</option>
                </select>
              </div>

              {!isSignalOnly ? (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Margin / Trade ($)</label>
                  <input
                    type="number"
                    min={10}
                    max={50000}
                    value={cfg.investmentUsd}
                    onChange={(e) =>
                      updateConfig({ investmentUsd: Math.max(10, Number(e.target.value) || 100) })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Min Scanner Score</label>
                  <input
                    type="number"
                    min={30}
                    max={95}
                    value={cfg.minScannerScore}
                    onChange={(e) =>
                      updateConfig({
                        minScannerScore: Math.max(30, Math.min(95, Number(e.target.value) || 55)),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white"
                  />
                </div>
              )}

              {cfg.marketType === 'FUTURES' && (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Leverage (1x–10x)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={cfg.leverage}
                    onChange={(e) =>
                      updateConfig({
                        leverage: Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 3))),
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-white"
                  />
                </div>
              )}

              {isSignalOnly && (
                <div>
                  <label className="block text-[10px] text-sky-400 mb-1">Channel Signal Rate</label>
                  <select
                    value={cfg.signalCadenceMinutes ?? 35}
                    onChange={(e) =>
                      updateConfig({
                        signalCadenceMinutes: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full bg-slate-950 border border-sky-500/30 rounded-lg px-2.5 py-2 text-white"
                  >
                    <option value={55}>1 Signal / Hour (Every 55m)</option>
                    <option value={35}>1–2 Signals / Hour (Every 35m · Default)</option>
                    <option value={20}>3 Signals / Hour (Every 20m)</option>
                    <option value={0}>Instant (After TP3/SL Only)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10px] text-emerald-400 mb-1">TP1 Target (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  value={cfg.tp1Percent}
                  onChange={(e) =>
                    updateConfig({ tp1Percent: Math.max(0.5, Number(e.target.value) || 3) })
                  }
                  className="w-full bg-slate-950 border border-emerald-500/30 rounded-lg px-2.5 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] text-emerald-400 mb-1">TP1 Close (%)</label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={cfg.tp1ClosePercent}
                  onChange={(e) =>
                    updateConfig({
                      tp1ClosePercent: Math.max(10, Math.min(80, Number(e.target.value) || 35)),
                    })
                  }
                  className="w-full bg-slate-950 border border-emerald-500/30 rounded-lg px-2.5 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] text-emerald-300 mb-1">TP2 Target (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  value={cfg.tp2Percent}
                  onChange={(e) =>
                    updateConfig({ tp2Percent: Math.max(1, Number(e.target.value) || 6) })
                  }
                  className="w-full bg-slate-950 border border-emerald-500/30 rounded-lg px-2.5 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] text-emerald-300 mb-1">TP2 Close (%)</label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={cfg.tp2ClosePercent}
                  onChange={(e) =>
                    updateConfig({
                      tp2ClosePercent: Math.max(10, Math.min(80, Number(e.target.value) || 35)),
                    })
                  }
                  className="w-full bg-slate-950 border border-emerald-500/30 rounded-lg px-2.5 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] text-cyan-300 mb-1">TP3 Final Target (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={1.5}
                  value={cfg.tp3Percent}
                  onChange={(e) =>
                    updateConfig({ tp3Percent: Math.max(1.5, Number(e.target.value) || 10) })
                  }
                  className="w-full bg-slate-950 border border-cyan-500/30 rounded-lg px-2.5 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] text-rose-400 mb-1">Stop-Loss SL (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  value={cfg.stopLossPercent}
                  onChange={(e) =>
                    updateConfig({ stopLossPercent: Math.max(0.5, Number(e.target.value) || 4) })
                  }
                  className="w-full bg-slate-950 border border-rose-500/40 rounded-lg px-2.5 py-2 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs font-mono">
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.autoPickTopCoin}
                  onChange={(e) => updateConfig({ autoPickTopCoin: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span className="text-slate-200">
                  {isTa ? 'Scanner-இல் #1 சிறந்த Coin தானே எடு' : 'Auto-Pick Top #1 Scanned Coin'}
                </span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.autoContinueNextCoin}
                  onChange={(e) => updateConfig({ autoContinueNextCoin: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span className="text-slate-200">
                  {isTa ? 'முடிந்ததும் அடுத்த Coin-க்குத் தொடர்' : 'Auto-Scan Next Coin After Close'}
                </span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.moveSlToBeOnTp1}
                  onChange={(e) => updateConfig({ moveSlToBeOnTp1: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span className="text-slate-200">
                  {isTa ? 'TP1 வந்ததும் SL → Breakeven' : 'Move SL → Breakeven on TP1'}
                </span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.moveSlToTp1OnTp2}
                  onChange={(e) => updateConfig({ moveSlToTp1OnTp2: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span className="text-slate-200">
                  {isTa ? 'TP2 வந்ததும் SL → TP1 Lock' : 'Lock SL → TP1 Price on TP2'}
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Signal / Trade History & Live Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-400" />
              <span>
                {isSignalOnly
                  ? isTa
                    ? `அனுப்பப்பட்ட Channel Signals (${botState.trades.length})`
                    : `Broadcasted Channel Signals (${botState.trades.length})`
                  : isTa
                  ? 'தனி பாட் வர்த்தக வரலாறு'
                  : `Isolated Single-Bot Trades (${botState.trades.length})`}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setIsMonthlyReportOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-mono font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{isTa ? 'Monthly Signal-to-SL CSV' : 'Monthly Signal-to-SL CSV'}</span>
            </button>
          </div>
          {botState.trades.length === 0 ? (
            <p className="text-xs font-mono text-slate-500 py-4 text-center">
              {isSignalOnly
                ? isTa
                  ? 'இன்னும் சிக்னல்கள் இல்லை. Start Channel Signals அல்லது மேலே Send to Channel அழுத்தவும்.'
                  : 'No signals broadcasted yet. Click Start Channel Signals or Send to Channel on any coin.'
                : isTa
                ? 'இன்னும் வர்த்தகங்கள் இல்லை. Start Single Bot அழுத்தவும்.'
                : 'No trades executed yet in this isolated menu.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {botState.trades.map((tr) => (
                <div
                  key={tr.id}
                  className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-cyan-300">
                        {tr.stage}
                      </span>
                      <span className="font-bold text-white">{tr.symbol}</span>
                      <span className="text-slate-400">{tr.side}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">{tr.reason}</div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-slate-200 font-bold">{fmtScannerPx(tr.price)}</div>
                    {tr.stage !== 'ENTRY' && tr.mode !== 'SIGNAL_ONLY' && (
                      <div className={tr.pnlUsd >= 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        {tr.pnlUsd >= 0 ? '+' : '-'}${Math.abs(tr.pnlUsd).toFixed(2)}
                      </div>
                    )}
                    {tr.stage !== 'ENTRY' && tr.mode === 'SIGNAL_ONLY' && tr.outcome && (
                      <div className={tr.outcome === 'WIN' ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        {tr.stage === 'EXPIRED' ? 'EXPIRED' : tr.outcome}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>{isTa ? 'தனி பாட் பதிவுகள்' : `Isolated Activity Logs (${botState.logs.length})`}</span>
          </h3>
          {botState.logs.length === 0 ? (
            <p className="text-xs font-mono text-slate-500 py-4 text-center">
              {isTa ? 'செயல்பாட்டு பதிவுகள் இல்லை.' : 'Start Scanner Bot to stream live coin scan & channel signal logs.'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1 text-[11px] font-mono">
              {botState.logs.map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded bg-slate-950 border border-slate-800/80 text-slate-300"
                >
                  <span className="text-slate-500 mr-2">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                  <span>{log.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
        bots={bots}
        orders={orders}
        tickers={tickers}
        externalTrades={externalTrades}
        scannerState={botState}
        userId={userId}
        language={language}
        initialSection="signal-to-sl"
      />
    </div>
  );
};
