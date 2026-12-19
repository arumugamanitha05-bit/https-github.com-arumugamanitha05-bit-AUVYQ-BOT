import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Send,
  Bot,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  RotateCcw,
  ArrowRight,
  Wallet,
  Activity,
  AlertTriangle,
  Cpu,
  Search,
} from 'lucide-react';
import {
  FUTURES_PROFIT_ALGORITHMS,
  buildFuturesBotDraftFromAlgorithm,
  recommendFuturesAlgorithmsForCondition,
} from '../../services/futuresProfitAlgorithms';
import {
  CryptoTicker,
  BotModel,
  Mode,
  Order,
  DailyLossProtection,
  StrategyType,
  AiBotDraft,
  AiChatMessage,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { storage } from '../../services/storage';
import { CoinSearchSelect } from '../Common/CoinSearchSelect';
import {
  createTradingSyncTracker,
  mergeAiChatMessages,
  subscribeToAiChatHistory,
  syncAiChatHistoryToFirestore,
  TradingSyncTracker,
} from '../../services/tradingFirestoreService';
import { getOptionalFirebaseAuthHeaders } from '../../services/firebase';
import {
  computeScannerSignalAccounting,
  loadScannerSingleBotState,
} from '../../services/scannerSingleBotEngine';
import { computeQuantAssistantTradeStats } from '../../services/quantAssistantLocal';

interface GeminiCopilotModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  bots?: BotModel[];
  orders?: Order[];
  mode?: Mode;
  activeBalance?: number;
  futuresBalance?: number;
  dailyLossProtection?: DailyLossProtection;
  panicSwitchActive?: boolean;
  language?: Language;
  userId?: string;
  isCloudSyncEnabled?: boolean;
  initialPrompt?: { text: string; pair?: string; nonce: number } | null;
  onApplyStrategy?: (draft: AiBotDraft) => void;
}

const VALID_STRATEGIES: StrategyType[] = [
  'GRID',
  'DCA',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'AI_ADAPTIVE',
  'REAL_SMART_CONFLUENCE',
  'FUTURES_GRID',
  'SCALP',
];

const normalizeStrategyValue = (raw?: string): StrategyType => {
  const s = (raw || '').trim().toUpperCase();
  if (VALID_STRATEGIES.includes(s as StrategyType)) return s as StrategyType;
  if (s.includes('FUTURES') || s.includes('PERPETUAL') || s.includes('LEVERAGE')) return 'FUTURES_GRID';
  if (s.includes('SCALP') || s.includes('SCALPING') || s.includes('QUICK')) return 'SCALP';
  if (s.includes('CONFLUENCE')) return 'REAL_SMART_CONFLUENCE';
  if (s.includes('DCA') || s.includes('MARTINGALE')) return 'DCA';
  if (s.includes('RSI')) return 'RSI_MOMENTUM';
  if (s.includes('MACD')) return 'MACD_CROSS';
  if (s.includes('ADAPTIVE')) return 'AI_ADAPTIVE';
  return 'GRID';
};

const COPY = {
  en: {
    title: 'AUVYQ AI Assistant',
    subtitle: 'Live market intelligence, bot diagnostics & strategy builder',
    greeting:
      'Hello! I am your AUVYQ AI Assistant. I can audit your running and 0-trade bots, analyze live Binance pairs, check Stop-Loss risk, or build a ready-to-launch strategy blueprint. How can I help you trade smarter today?',
    placeholder: 'Ask AUVYQ AI about pairs, bots, risk, or strategy setups...',
    send: 'Send',
    clear: 'Reset Chat',
    confirmClear: 'Clear History?',
    cancelClear: 'Keep',
    savedBadge: 'SAVED',
    thinking: 'AUVYQ AI is analyzing live prices & your bot fleet...',
    running: 'Running',
    zeroTrades: '0 Trades',
    focusPair: 'Focus Pair',
    applyBot: 'Apply & Deploy Bot',
    blueprintTitle: 'AI Strategy Blueprint',
    range: 'Price Range',
    grids: 'Grids',
    capital: 'Capital',
    tpSl: 'TP / SL',
    retry: 'Retry',
    quickPrompts: [
      'Best 3× Futures Profit Algorithm for BTC/USDT',
      'Audit my bots & 0-trade bots',
      'Suggest an ETH/USDT Futures Long/Short setup',
      'Check my portfolio & Stop-Loss risk',
    ],
  },
  ta: {
    title: 'AUVYQ AI Trader Mentor',
    subtitle: '100 Futures Algorithms & அனுபவமிக்க ட்ரேடர் பயிற்சி',
    greeting:
      'வணக்கம் ட்ரேடர்! நான் உங்கள் AUVYQ AI Trader Mentor. ஒரு அனுபவமிக்க ஆசிரியர் போல உங்கள் பாட்கள், தொடர் இழப்புக்கான காரணங்கள், நேரடி சந்தை நிலை மற்றும் Stop-Loss பாதுகாப்பை துல்லியமாக ஆய்வு செய்து உங்களுக்கு வழிகாட்டுவேன். இன்று எதைப் பற்றி ஆய்வு செய்ய வேண்டும்?',
    placeholder: 'நாணயம், தொடர் இழப்புக் காரணம், 100 Futures அல்காரிதம் பற்றி கேளுங்கள்...',
    send: 'அனுப்பு',
    clear: 'புதிய உரையாடல்',
    confirmClear: 'வரலாற்றை அழிக்கவா?',
    cancelClear: 'வேண்டாம்',
    savedBadge: 'சேமிக்கப்பட்டது',
    thinking: 'AUVYQ AI Trader Mentor நேரடி சந்தை மற்றும் பாட்களை ஆய்வு செய்கிறது...',
    running: 'இயங்கும்',
    zeroTrades: '0 வர்த்தகம்',
    focusPair: 'நாணயம்',
    applyBot: 'பாட்டை உடனே அமைக்கவும்',
    blueprintTitle: 'AI பாட் உத்தி பரிந்துரை',
    range: 'விலை வரம்பு',
    grids: 'Grid எண்ணிக்கை',
    capital: 'முதலீடு',
    tpSl: 'TP / SL',
    retry: 'மீண்டும் முயற்சி',
    quickPrompts: [
      'மொத்தம் எத்தனை trade நடந்திருக்கு?',
      'சிறந்த 3× Futures Profit Algorithm அமைப்பு கொடு',
      'என் பாட்கள் & 0 வர்த்தக பாட்களை ஆய்வு செய்',
      'என் Stop-Loss & Risk நிலையை சரிபார்',
    ],
  },
  si: {
    title: 'AUVYQ AI සහායක',
    subtitle: 'සජීවී වෙළඳපොළ විශ්ලේෂණය, බොට් පරීක්ෂාව සහ උපායමාර්ග',
    greeting:
      'ආයුබෝවන්! මම ඔබේ AUVYQ AI සහායකයා. ඔබේ ක්‍රියාත්මක සහ 0-ගනුදෙනු බොට්ස් පරීක්ෂා කිරීමට, සජීවී Binance මිල ගණන් විශ්ලේෂණය කිරීමට, සහ ක්ෂණිකව ක්‍රියාත්මක කළ හැකි Grid/DCA බොට් සැලසුම් සෑදීමට මට උදව් කළ හැකියි.',
    placeholder: 'වෙළඳපොළ, බොට්ස් හෝ උපායමාර්ග ගැන අසන්න...',
    send: 'යවන්න',
    clear: 'අලුතින් අරඹන්න',
    confirmClear: 'ඉතිහාසය මකන්නද?',
    cancelClear: 'තබන්න',
    savedBadge: 'සුරැකිණි',
    thinking: 'AUVYQ AI සජීවී වෙළඳපොළ සහ බොට්ස් විශ්ලේෂණය කරමින් සිටී...',
    running: 'සක්‍රීය',
    zeroTrades: '0 ගනුදෙනු',
    focusPair: 'යුගලය',
    applyBot: 'බොට් සැලසුම යොදන්න',
    blueprintTitle: 'AI බොට් උපායමාර්ග සැලසුම',
    range: 'මිල පරාසය',
    grids: 'Grid ගණන',
    capital: 'ප්‍රාග්ධනය',
    tpSl: 'TP / SL',
    retry: 'නැවත උත්සාහ කරන්න',
    quickPrompts: [
      'මගේ බොට්ස් සහ 0-ගනුදෙනු බොට්ස් පරීක්ෂා කරන්න',
      'BTC/USDT සඳහා හොඳම Grid Bot සැකසුම දෙන්න',
      'ETH/USDT DCA උපායමාර්ගයක් යෝජනා කරන්න',
      'මගේ Stop-Loss සහ අවදානම පරීක්ෂා කරන්න',
    ],
  },
};

const buildWelcomeMessage = (lang: Language): AiChatMessage => {
  const localized = COPY[lang] || COPY.en;
  return {
    id: 'msg_welcome',
    role: 'assistant',
    content: localized.greeting,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    followUpPrompts: localized.quickPrompts.slice(0, 3),
  };
};

const withWelcomeMessage = (history: AiChatMessage[], lang: Language): AiChatMessage[] => {
  const realMessages = (history || []).filter((m) => m && m.id && m.id !== 'msg_welcome');
  return [buildWelcomeMessage(lang), ...realMessages];
};

export const GeminiCopilotModal: React.FC<GeminiCopilotModalProps> = ({
  isOpen,
  onClose,
  tickers,
  bots = [],
  orders = [],
  mode = 'PAPER',
  activeBalance = 0,
  futuresBalance,
  dailyLossProtection,
  panicSwitchActive = false,
  language = 'en',
  userId,
  isCloudSyncEnabled = false,
  initialPrompt = null,
  onApplyStrategy,
}) => {
  const copy = COPY[language] || COPY.en;
  const [selectedFocusPair, setSelectedFocusPair] = useState<string>(
    tickers[0]?.symbol || 'BTC/USDT'
  );
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<AiChatMessage[]>(() =>
    withWelcomeMessage(storage.getAiChatHistory(userId), language)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [lastUserMessage, setLastUserMessage] = useState<string>('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [streamFlushTick, setStreamFlushTick] = useState(0);
  const [showAlgoDrawer, setShowAlgoDrawer] = useState(false);
  const [algoSearch, setAlgoSearch] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const isStreamingRef = useRef(false);
  const hasExplicitResetRef = useRef(false);
  const lastHandledNonceRef = useRef<number>(0);
  const pendingSendRef = useRef<((text: string) => void) | null>(null);
  const messagesRef = useRef<AiChatMessage[]>(messages);
  const languageRef = useRef<Language>(language);
  const chatSyncTrackerRef = useRef<TradingSyncTracker>(createTradingSyncTracker());

  messagesRef.current = messages;
  languageRef.current = language;

  const persistMessages = (nextMessages: AiChatMessage[], explicitResetIso?: string) => {
    const realMessages = nextMessages.filter((m) => m && m.id && m.id !== 'msg_welcome');
    storage.saveAiChatHistory(realMessages, userId);
    if (explicitResetIso) {
      storage.saveAiChatResetAt(explicitResetIso, userId);
    }
    if (userId && isCloudSyncEnabled) {
      const resetAt = explicitResetIso ?? storage.getAiChatResetAt(userId);
      void syncAiChatHistoryToFirestore(
        userId,
        realMessages,
        chatSyncTrackerRef.current,
        undefined,
        resetAt
      ).catch(() => {});
    }
  };

  useEffect(() => {
    if (!isLoading) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  // Reload/merge user-scoped local history when auth UID resolves or changes
  useEffect(() => {
    const localStored = storage.getAiChatHistory(userId);
    const localResetAt = storage.getAiChatResetAt(userId);
    setMessages((prev) => {
      const prevReal = prev.filter((m) => m && m.id && m.id !== 'msg_welcome');
      const combined = mergeAiChatMessages(
        prevReal,
        localStored.length > 0
          ? {
              chatId: 'default_copilot',
              uid: userId || 'local',
              messages: localStored,
              updatedAtIso: new Date().toISOString(),
              resetAtIso: localResetAt,
            }
          : null,
        localResetAt
      );
      return withWelcomeMessage(combined, languageRef.current);
    });
  }, [userId]);

  // Subscribe & sync AI chat history with Firestore across sessions/devices
  useEffect(() => {
    chatSyncTrackerRef.current = createTradingSyncTracker();
    if (!userId || !isCloudSyncEnabled) return;

    const unsubscribe = subscribeToAiChatHistory(
      userId,
      chatSyncTrackerRef.current,
      (cloudDoc) => {
        if (isStreamingRef.current) return;
        const localStored = storage.getAiChatHistory(userId);
        const currentReal = messagesRef.current.filter(
          (m) => m && m.id && m.id !== 'msg_welcome'
        );
        const seedLocal = currentReal.length > 0 ? currentReal : localStored;
        const localResetAt = storage.getAiChatResetAt(userId);
        const merged = mergeAiChatMessages(seedLocal, cloudDoc, localResetAt);

        storage.saveAiChatHistory(merged, userId);
        if (cloudDoc?.resetAtIso && cloudDoc.resetAtIso > localResetAt) {
          storage.saveAiChatResetAt(cloudDoc.resetAtIso, userId);
        }

        setMessages(withWelcomeMessage(merged, languageRef.current));

        const cloudCount = cloudDoc?.messages?.length ?? 0;
        if ((!cloudDoc && merged.length > 0) || (cloudDoc && merged.length > cloudCount)) {
          void syncAiChatHistoryToFirestore(
            userId,
            merged,
            chatSyncTrackerRef.current,
            undefined,
            localResetAt
          ).catch(() => {});
        }
      },
      (err) => {
        console.warn('AI Chat Firestore sync warning:', err.message);
      }
    );

    return () => unsubscribe();
  }, [userId, isCloudSyncEnabled]);

  // Keep welcome bubble localized when language changes without touching conversation turns
  useEffect(() => {
    setMessages((prev) => withWelcomeMessage(prev, language));
  }, [language]);

  // Persist completed conversation changes to localStorage + Firestore
  useEffect(() => {
    if (isLoading || isStreamingRef.current) return;
    const realMessages = messages.filter((m) => m && m.id && m.id !== 'msg_welcome');
    if (realMessages.length === 0 && !hasExplicitResetRef.current) {
      return;
    }
    hasExplicitResetRef.current = false;
    storage.saveAiChatHistory(realMessages, userId);
    if (userId && isCloudSyncEnabled) {
      const resetAt = storage.getAiChatResetAt(userId);
      void syncAiChatHistoryToFirestore(
        userId,
        realMessages,
        chatSyncTrackerRef.current,
        undefined,
        resetAt
      ).catch(() => {});
    }
  }, [messages, isLoading, streamFlushTick, userId, isCloudSyncEnabled]);

  useEffect(() => {
    if (!confirmResetOpen) return;
    const timeout = window.setTimeout(() => setConfirmResetOpen(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [confirmResetOpen]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmResetOpen(false);
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, isOpen]);

  useEffect(() => {
    if (!isOpen || !initialPrompt?.text || initialPrompt.nonce === lastHandledNonceRef.current) {
      return;
    }
    lastHandledNonceRef.current = initialPrompt.nonce;
    if (initialPrompt.pair) {
      setSelectedFocusPair(initialPrompt.pair);
    }
    const timer = window.setTimeout(() => {
      pendingSendRef.current?.(initialPrompt.text);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialPrompt]);

  if (!isOpen) return null;

  const runningBotsCount = bots.filter((b) => b.status === 'RUNNING').length;
  const zeroTradesCount = bots.filter((b) => Number(b.tradesExecuted || 0) === 0).length;
  const persistedTurnsCount = messages.filter((m) => m.id !== 'msg_welcome' && !m.isError).length;
  const latestSource = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && !m.isError && m.source)?.source;
  const headerEngineLabel =
    latestSource === 'GEMINI_4_HYDROGEN'
      ? 'GEMINI 4'
      : latestSource === 'GEMINI_3_5_FLASH_LITE' || latestSource === 'GEMINI_3_1_FLASH_LITE'
      ? 'GEMINI FLASH LITE'
      : latestSource === 'LOCAL_QUANT_ENGINE'
      ? 'QUANT ENGINE'
      : 'AUVYQ AI · GEMINI';
  const focusTicker = tickers.find((t) => t.symbol === selectedFocusPair) || tickers[0];
  const filteredFuturesAlgos = recommendFuturesAlgorithmsForCondition({
    query: algoSearch,
    change24h: focusTicker?.change24h || 0,
    limit: 24,
  });

  const normalizeBotDraft = (rawBot: any): AiBotDraft | undefined => {
    if (!rawBot || !rawBot.shouldSuggest) return undefined;
    const strategyValue = normalizeStrategyValue(rawBot.strategy);
    const isFutures = strategyValue === 'FUTURES_GRID';
    const rawLev = Number(rawBot.leverage);
    const leverage = isFutures
      ? Math.max(1, Math.min(10, Number.isFinite(rawLev) && rawLev > 0 ? Math.round(rawLev) : 3))
      : undefined;
    const rawSide = String(rawBot.futuresSide || '').trim().toUpperCase();
    const futuresSide =
      isFutures && (rawSide === 'LONG' || rawSide === 'SHORT')
        ? (rawSide as 'LONG' | 'SHORT')
        : undefined;
    const tp3 = Number(rawBot.tp3Percent || rawBot.takeProfitPercent) || (isFutures ? 9.0 : 2.5);
    return {
      name: rawBot.name || `AUVYQ ${rawBot.symbol || selectedFocusPair} Bot`,
      symbol: rawBot.symbol || selectedFocusPair,
      strategy: strategyValue,
      lowerPrice: Number(rawBot.lowerPrice) || undefined,
      upperPrice: Number(rawBot.upperPrice) || undefined,
      gridCount: Math.max(2, Math.min(24, Number(rawBot.gridCount) || (isFutures ? 6 : 8))),
      investmentAmount: Number(rawBot.investmentAmount) || (isFutures ? 300 : 1000),
      takeProfitPercent: tp3,
      stopLossPercent:
        rawBot.stopLossPercent !== undefined ? Number(rawBot.stopLossPercent) : isFutures ? 3.6 : 2.0,
      leverage,
      futuresSide,
      marginType: isFutures ? 'ISOLATED' : undefined,
      multiTpEnabled: isFutures ? true : undefined,
      tp1Percent: isFutures ? Number(rawBot.tp1Percent) || Number((tp3 * 0.28).toFixed(1)) : undefined,
      tp2Percent: isFutures ? Number(rawBot.tp2Percent) || Number((tp3 * 0.6).toFixed(1)) : undefined,
      tp3Percent: isFutures ? tp3 : undefined,
      trailingStopEnabled: true,
      trailingStopPercent: Number(rawBot.trailingStopPercent) || (isFutures ? 0.75 : 0.8),
      moveSlOnTp1: isFutures ? true : undefined,
      autoPauseOnTradeClose: true,
      rationale: rawBot.rationale || undefined,
    };
  };

  const handleCancelRequest = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    isStreamingRef.current = false;
    setIsLoading(false);
  };

  const sendMessage = async (textToSend: string) => {
    const cleanText = textToSend.trim();
    if (!cleanText || isLoading) return;

    const nowDate = new Date();
    const nowTime = nowDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMessage: AiChatMessage = {
      id: 'usr_' + Date.now(),
      role: 'user',
      content: cleanText,
      timestamp: nowTime,
      createdAtIso: nowDate.toISOString(),
    };
    const streamMsgId = 'ast_' + (Date.now() + 1);

    const conversationSnapshot = [...messages, userMessage];
    setMessages(conversationSnapshot);
    persistMessages(conversationSnapshot);
    setPrompt('');
    setLastUserMessage(cleanText);
    setIsLoading(true);

    try {
      const historyPayload = messages
        .filter((m) => !m.isError && m.id !== 'msg_welcome')
        .slice(-6)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const sortedBotsForContext = [...bots].sort((a, b) => {
        const tradeDiff = Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0);
        if (tradeDiff !== 0) return tradeDiff;
        if (a.status === 'RUNNING' && b.status !== 'RUNNING') return -1;
        if (b.status === 'RUNNING' && a.status !== 'RUNNING') return 1;
        return 0;
      });
      const scannerState = loadScannerSingleBotState(userId);
      const scannerAccounting = computeScannerSignalAccounting(scannerState);
      const tradeStats = computeQuantAssistantTradeStats({
        bots,
        orders,
        mode,
        futuresBalance,
        scannerAccounting,
        dailyLossProtection,
      });

      const requestBody = JSON.stringify({
        message: cleanText,
        history: historyPayload,
        language,
        stream: true,
        context: {
          mode,
          activeBalance,
          futuresBalance,
          focusPair: selectedFocusPair,
          tradeStats,
          lossForensics: tradeStats.lossForensics,
          tickers: tickers.slice(0, 6).map((t) => ({
            symbol: t.symbol,
            price: t.price,
            change24h: t.change24h,
            high24h: t.high24h,
            low24h: t.low24h,
          })),
          bots: sortedBotsForContext.slice(0, 25).map((b) => ({
            id: b.id,
            name: b.name,
            pair: b.pair,
            strategy: b.strategy,
            status: b.status,
            mode: b.mode,
            totalPnL: b.totalPnL,
            tradesExecuted: b.tradesExecuted,
            winCount: b.winCount,
            lossCount: b.lossCount,
            pausedBy: b.pausedBy,
            pauseReason: b.pauseReason,
            recentLog: b.logs?.[0]?.message,
            config: {
              stopLossPercent: b.config?.stopLossPercent,
              takeProfitPercent: b.config?.takeProfitPercent,
              leverage: b.config?.leverage,
              futuresSide: b.config?.futuresSide,
            },
          })),
          dailyLossCount:
            dailyLossProtection?.currentDayLosses ??
            tradeStats.lossForensics?.dailyLossCount ??
            0,
          maxDailyLosses: dailyLossProtection?.maxLossesPerDay ?? 3,
          circuitBreakerTripped: Boolean(
            dailyLossProtection?.isCircuitBreakerTripped ||
              tradeStats.lossForensics?.circuitBreakerTripped
          ),
          panicSwitchActive,
        },
      });

      const controller = new AbortController();
      activeAbortRef.current = controller;
      let timeoutId = window.setTimeout(() => controller.abort(), 24000);
      const resetStreamWatchdog = (ms: number) => {
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(() => controller.abort(), ms);
      };

      try {
        const authHeaders = await getOptionalFirebaseAuthHeaders();
        const res = await fetch('/api/ai/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: requestBody,
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (res.status === 401) {
            throw new Error(
              language === 'ta'
                ? 'AUVYQ AI பயன்படுத்த மின்னஞ்சல் சரிபார்க்கப்பட்ட கணக்கில் உள்நுழையவும்.'
                : language === 'si'
                ? 'AUVYQ AI භාවිතා කිරීමට සත්‍යාපිත ගිණුමකින් පිවිසෙන්න.'
                : 'Please sign in with a verified account to use AUVYQ AI.'
            );
          }
          throw new Error(errData.error || `Request failed (${res.status})`);
        }

        resetStreamWatchdog(20000);

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && res.body) {
        isStreamingRef.current = true;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let streamedText = '';
        let hasCreatedBubble = false;
        let resolvedSource: string | undefined;

        const upsertStreamBubble = (
          text: string,
          extras?: Partial<AiChatMessage>
        ) => {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === streamMsgId);
            if (!exists) {
              return [
                ...prev,
                {
                  id: streamMsgId,
                  role: 'assistant',
                  content: text,
                  timestamp: new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                  createdAtIso: new Date().toISOString(),
                  source: resolvedSource,
                  ...extras,
                },
              ];
            }
            return prev.map((m) =>
              m.id === streamMsgId
                ? {
                    ...m,
                    content: text,
                    source: resolvedSource || m.source,
                    ...extras,
                  }
                : m
            );
          });
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetStreamWatchdog(20000);
          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split('\n\n');
          sseBuffer = frames.pop() || '';

          for (const frame of frames) {
            const line = frame
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            let evt: any;
            try {
              evt = JSON.parse(line.slice(6));
            } catch {
              continue;
            }

            if (evt.type === 'meta') {
              resolvedSource = evt.source;
            } else if (evt.type === 'chunk' && typeof evt.text === 'string') {
              streamedText += evt.text;
              hasCreatedBubble = true;
              setIsLoading(false);
              upsertStreamBubble(streamedText);
            } else if (evt.type === 'done') {
              resolvedSource = evt.source || resolvedSource;
              const finalText =
                typeof evt.reply === 'string' && evt.reply.trim()
                  ? evt.reply
                  : streamedText || 'Analysis completed.';
              hasCreatedBubble = true;
              isStreamingRef.current = false;
              setIsLoading(false);
              upsertStreamBubble(finalText, {
                sentiment: evt.sentiment,
                followUpPrompts: Array.isArray(evt.followUpPrompts)
                  ? evt.followUpPrompts.slice(0, 3)
                  : [],
                suggestedBot: normalizeBotDraft(evt.suggestedBot),
                source: resolvedSource,
              });
            } else if (evt.type === 'error') {
              throw new Error(evt.error || 'AI response error');
            }
          }
        }

        isStreamingRef.current = false;
        if (!hasCreatedBubble && streamedText) {
          upsertStreamBubble(streamedText);
        }
        setStreamFlushTick((t) => t + 1);
        return;
      }

      // Standard JSON fallback path
      const data = await res.json().catch(() => ({}));
      const assistantMsg: AiChatMessage = {
        id: streamMsgId,
        role: 'assistant',
        content:
          typeof data.reply === 'string' && data.reply.trim()
            ? data.reply
            : 'Analysis completed.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        createdAtIso: new Date().toISOString(),
        sentiment: data.sentiment,
        followUpPrompts: Array.isArray(data.followUpPrompts) ? data.followUpPrompts.slice(0, 3) : [],
        suggestedBot: normalizeBotDraft(data.suggestedBot),
        source: data.source,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      } finally {
        window.clearTimeout(timeoutId);
      }
    } catch (err: any) {
      isStreamingRef.current = false;
      const isTimeout = err?.name === 'AbortError';
      const isNetworkFail = /failed to fetch|networkerror|load failed/i.test(err?.message || '');
      const friendlyError = isTimeout
        ? language === 'ta'
          ? 'AI பதில் நேரம் முடிந்தது அல்லது நிறுத்தப்பட்டது. Retry அழுத்தவும்.'
          : language === 'si'
          ? 'AI ප්‍රතිචාර කාලය අවසන් හෝ නතර විය. Retry ඔබන්න.'
          : 'AI request timed out or was canceled. Tap Retry.'
        : isNetworkFail
        ? language === 'ta'
          ? 'இணையம் அல்லது சர்வர் இணைப்பு துண்டிக்கப்பட்டது. Retry அழுத்தவும்.'
          : language === 'si'
          ? 'සර්වර් සම්බන්ධතාවය බිඳ වැටුණි. Retry ඔබන්න.'
          : 'Connection to AUVYQ AI server dropped. Please tap Retry.'
        : err?.message || 'Unable to reach AUVYQ AI Assistant right now.';

      setMessages((prev) => [
        ...prev,
        {
          id: 'err_' + Date.now(),
          role: 'assistant',
          content: friendlyError,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          createdAtIso: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      activeAbortRef.current = null;
      isStreamingRef.current = false;
      setIsLoading(false);
    }
  };

  pendingSendRef.current = sendMessage;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(prompt);
  };

  const executeResetChat = () => {
    handleCancelRequest();
    const resetIso = new Date().toISOString();
    hasExplicitResetRef.current = true;
    setConfirmResetOpen(false);
    setMessages([buildWelcomeMessage(language)]);
    setLastUserMessage('');
    persistMessages([], resetIso);
  };

  const getSentimentBadge = (sentiment?: AiChatMessage['sentiment']) => {
    if (!sentiment) return null;
    const upper = String(sentiment).toUpperCase();
    if (upper === 'BULLISH') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold">
          <TrendingUp className="w-3 h-3" /> BULLISH
        </span>
      );
    }
    if (upper === 'BEARISH') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-mono font-bold">
          <TrendingDown className="w-3 h-3" /> BEARISH
        </span>
      );
    }
    if (upper === 'CAUTION') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold">
          <ShieldAlert className="w-3 h-3" /> CAUTION
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-mono font-bold">
        <Activity className="w-3 h-3" /> NEUTRAL
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full h-[90dvh] sm:h-[680px] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500/20 via-emerald-500/15 to-cyan-400/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Sparkles className="w-4 h-4 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  {copy.title}
                </h2>
                <span className="text-[9px] font-mono bg-cyan-950 text-cyan-300 px-1.5 py-0.5 rounded border border-cyan-800/80 font-bold">
                  {headerEngineLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">{copy.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {persistedTurnsCount > 0 && (
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[10px] font-mono">
                {copy.savedBadge}
              </span>
            )}
            {confirmResetOpen ? (
              <div className="flex items-center gap-1 bg-slate-950 border border-rose-500/40 rounded-lg px-2 py-1">
                <span className="text-[10px] text-rose-200 font-medium">{copy.confirmClear}</span>
                <button
                  type="button"
                  onClick={executeResetChat}
                  className="px-1.5 py-0.5 bg-rose-500 hover:bg-rose-400 text-white rounded text-[10px] font-bold transition-colors"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] transition-colors"
                >
                  {copy.cancelClear}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (persistedTurnsCount === 0) {
                    executeResetChat();
                  } else {
                    setConfirmResetOpen(true);
                  }
                }}
                title={copy.clear}
                className="p-2 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              aria-label="Close AI Assistant"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Context Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-800/80 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded font-bold border ${
                mode === 'LIVE'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : mode === 'DEMO'
                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              {mode}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Wallet className="w-3 h-3 text-emerald-400" />
              ${activeBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </span>
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <Bot className="w-3 h-3" />
              {runningBotsCount}/{bots.length} {copy.running}
            </span>
            {zeroTradesCount > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                {zeroTradesCount} {copy.zeroTrades}
              </span>
            )}
          </div>

            <div className="flex items-center gap-1.5 min-w-[200px]">
              <button
                type="button"
                onClick={() => setShowAlgoDrawer((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  showAlgoDrawer
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-300'
                }`}
              >
                <Cpu className="w-3 h-3" />
                <span>{FUTURES_PROFIT_ALGORITHMS.length} Futures Algos</span>
              </button>
              <span className="text-slate-500 text-[10px] whitespace-nowrap shrink-0">{copy.focusPair}:</span>
              <CoinSearchSelect
                tickers={tickers}
                value={selectedFocusPair}
                onChange={(nextSym) => setSelectedFocusPair(nextSym)}
                placeholder={language === 'ta' ? 'நாணயம் தேடுக...' : 'Search coin...'}
                compact
                accent="cyan"
                ariaLabel="Search AI focus pair"
              />
            </div>
          </div>

          {/* Collapsible 100 Futures Profit Algorithms Quick Selector inside AI Support Bot */}
          {showAlgoDrawer && (
            <div className="px-4 sm:px-6 py-3 border-b border-slate-800 bg-slate-950/90 space-y-2.5 max-h-64 overflow-y-auto shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {language === 'ta'
                      ? `100 Futures Profit Algorithms (${selectedFocusPair})`
                      : `100 Futures Profit Algorithms (${selectedFocusPair})`}
                  </span>
                </div>
                <div className="relative flex-1 max-w-[240px]">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={algoSearch}
                    onChange={(e) => setAlgoSearch(e.target.value)}
                    placeholder={language === 'ta' ? 'தேடுக (FPA-001, squeeze...)' : 'Filter (FPA-001, squeeze...)'}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1 text-[11px] text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredFuturesAlgos.map((algo) => (
                  <div
                    key={algo.id}
                    className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">
                        <span className="text-cyan-300 font-mono mr-1">{algo.id}</span>
                        {algo.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {algo.recommendedLeverage}× {algo.sideBias} · {algo.timeframe} · TP +{algo.tp3Percent}% / SL -{algo.stopLossPercent}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlgoDrawer(false);
                          sendMessage(
                            language === 'ta'
                              ? `${selectedFocusPair} நாணயத்திற்கு [${algo.id}] ${algo.name} (${algo.recommendedLeverage}× Isolated) Futures Algorithm உருவாக்க ஆலோசனை & Bot அமைப்பு கொடு.`
                              : `Evaluate [${algo.id}] ${algo.name} on ${selectedFocusPair} and build a ${algo.recommendedLeverage}× Isolated Futures Bot blueprint.`
                          );
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-mono font-bold cursor-pointer"
                      >
                        AI
                      </button>
                      {onApplyStrategy && (
                        <button
                          type="button"
                          onClick={() => {
                            const draft = buildFuturesBotDraftFromAlgorithm({
                              algorithm: algo,
                              symbol: selectedFocusPair,
                              currentPrice: focusTicker?.price || 70000,
                              capitalUsdt: 300,
                            });
                            onApplyStrategy(draft);
                          }}
                          className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-mono font-bold cursor-pointer"
                        >
                          Deploy
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Chat Stream */}
        <div className="flex-1 px-4 sm:px-6 py-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[84%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-emerald-500 text-slate-950 font-sans font-semibold rounded-br-sm shadow-md'
                    : m.isError
                    ? 'bg-rose-950/50 border border-rose-500/40 text-rose-200 rounded-bl-sm'
                    : 'bg-slate-950 border border-slate-800 text-slate-200 rounded-bl-sm'
                }`}
              >
                {m.role === 'assistant' && !m.isError && (m.sentiment || m.source) && (
                  <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-800/80">
                    <div className="flex items-center gap-1.5">
                      {getSentimentBadge(m.sentiment)}
                      {m.source && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                          {m.source === 'GEMINI_4_HYDROGEN'
                            ? 'GEMINI 4'
                            : m.source === 'GEMINI_3_5_FLASH_LITE' || m.source === 'GEMINI_3_1_FLASH_LITE'
                            ? 'GEMINI FLASH LITE'
                            : 'QUANT ENGINE'}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500">{m.timestamp}</span>
                  </div>
                )}

                {m.isError ? (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{m.content}</span>
                    </div>
                    {lastUserMessage && (
                      <button
                        type="button"
                        onClick={() => sendMessage(lastUserMessage)}
                        className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 rounded text-[11px] font-bold text-rose-200 shrink-0"
                      >
                        {copy.retry}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap font-sans text-[13px]">{m.content}</div>
                )}

                {/* Actionable Strategy Blueprint Card */}
                {m.role === 'assistant' && m.suggestedBot && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-900 border border-cyan-500/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-cyan-300 font-bold text-xs">
                        <Bot className="w-3.5 h-3.5" />
                        <span>{copy.blueprintTitle}: {m.suggestedBot.symbol}</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-cyan-300">
                        {m.suggestedBot.strategy}
                        {m.suggestedBot.strategy === 'FUTURES_GRID' && m.suggestedBot.leverage
                          ? ` · ${m.suggestedBot.leverage}× Isolated${m.suggestedBot.futuresSide ? ` · ${m.suggestedBot.futuresSide}` : ''}`
                          : ''}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                      {m.suggestedBot.lowerPrice && m.suggestedBot.upperPrice && (
                        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="text-slate-500 text-[9px] uppercase">{copy.range}</div>
                          <div className="text-white font-bold truncate">
                            ${m.suggestedBot.lowerPrice.toLocaleString()}–${m.suggestedBot.upperPrice.toLocaleString()}
                          </div>
                        </div>
                      )}
                      {m.suggestedBot.gridCount && (
                        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="text-slate-500 text-[9px] uppercase">{copy.grids}</div>
                          <div className="text-white font-bold">{m.suggestedBot.gridCount}</div>
                        </div>
                      )}
                      {m.suggestedBot.investmentAmount && (
                        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="text-slate-500 text-[9px] uppercase">{copy.capital}</div>
                          <div className="text-emerald-400 font-bold">
                            ${m.suggestedBot.investmentAmount.toLocaleString()}
                          </div>
                        </div>
                      )}
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-slate-500 text-[9px] uppercase">{copy.tpSl}</div>
                        <div className="text-cyan-300 font-bold">
                          +{m.suggestedBot.takeProfitPercent || 3.5}% / -{m.suggestedBot.stopLossPercent || 2.0}%
                        </div>
                      </div>
                    </div>

                    {m.suggestedBot.rationale && (
                      <p className="text-[11px] text-slate-400 font-sans">
                        {m.suggestedBot.rationale}
                      </p>
                    )}

                    {onApplyStrategy && (
                      <button
                        type="button"
                        onClick={() => onApplyStrategy(m.suggestedBot!)}
                        className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md"
                      >
                        <span>{copy.applyBot}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Follow-up prompt suggestions */}
                {m.role === 'assistant' && m.followUpPrompts && m.followUpPrompts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.followUpPrompts.map((fp) => (
                      <button
                        key={fp}
                        type="button"
                        disabled={isLoading}
                        onClick={() => sendMessage(fp)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/40 text-[11px] text-cyan-200 transition-colors text-left"
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {m.role === 'user' && (
                <span className="text-[10px] font-mono text-slate-500 mt-1 px-1">
                  {m.timestamp}
                </span>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="p-3 bg-slate-950 border border-cyan-900/60 rounded-xl text-cyan-300 text-xs flex items-center gap-2.5 font-mono">
                <Sparkles className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
                <span>
                  {copy.thinking}
                  {elapsedSec > 0 && <span className="text-slate-400 ml-1.5">({elapsedSec}s)</span>}
                </span>
                <button
                  type="button"
                  onClick={handleCancelRequest}
                  className="ml-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] border border-slate-700 shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Starter Quick Actions Strip */}
        <div className="px-4 sm:px-6 py-2 border-t border-slate-800/70 bg-slate-950/60 flex items-center gap-2 overflow-x-auto shrink-0">
          {copy.quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={isLoading}
              onClick={() => sendMessage(qp)}
              className="px-2.5 py-1 bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-[11px] rounded-lg border border-slate-700/60 whitespace-nowrap transition-colors shrink-0"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900 flex gap-2 shrink-0"
        >
          <input
            type="text"
            placeholder={copy.placeholder}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-cyan-500 font-sans"
          />
          <button
            type="submit"
            disabled={isLoading || !prompt.trim()}
            className="px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{copy.send}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
