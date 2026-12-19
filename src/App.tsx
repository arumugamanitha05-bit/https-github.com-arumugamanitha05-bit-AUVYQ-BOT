import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { Sparkles } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { MarketOverview } from './components/Home/MarketOverview';
import { TradingViewBotPreset } from './components/Home/TradingViewChart';
import { Sidebar } from './components/Sidebar';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ErrorBoundary } from './components/ErrorBoundary';
import { lazyWithRetry } from './utils/lazyWithRetry';

const QuickTradeModal = lazyWithRetry(() => import('./components/Home/QuickTradeModal').then((m) => ({ default: m.QuickTradeModal })), 'QuickTradeModal');
const BotDashboard = lazyWithRetry(() => import('./components/Bots/BotDashboard').then((m) => ({ default: m.BotDashboard })), 'BotDashboard');
const CreateBotModal = lazyWithRetry(() => import('./components/Bots/CreateBotModal').then((m) => ({ default: m.CreateBotModal })), 'CreateBotModal');
const QuickBacktestModal = lazyWithRetry(() => import('./components/Bots/QuickBacktestModal').then((m) => ({ default: m.QuickBacktestModal })), 'QuickBacktestModal');
const AutoSpotLauncherModal = lazyWithRetry(() => import('./components/Bots/AutoSpotLauncherModal').then((m) => ({ default: m.AutoSpotLauncherModal })), 'AutoSpotLauncherModal');
const AutoFuturesLauncherModal = lazyWithRetry(() => import('./components/Bots/AutoFuturesLauncherModal').then((m) => ({ default: m.AutoFuturesLauncherModal })), 'AutoFuturesLauncherModal');
const DemoApiDashboard = lazyWithRetry(() => import('./components/DemoAPI/DemoApiDashboard').then((m) => ({ default: m.DemoApiDashboard })), 'DemoApiDashboard');
const HistoryDashboard = lazyWithRetry(() => import('./components/History/HistoryDashboard').then((m) => ({ default: m.HistoryDashboard })), 'HistoryDashboard');
const EducationDashboard = lazyWithRetry(() => import('./components/Education/EducationDashboard').then((m) => ({ default: m.EducationDashboard })), 'EducationDashboard');
const SettingsDashboard = lazyWithRetry(() => import('./components/Settings/SettingsDashboard').then((m) => ({ default: m.SettingsDashboard })), 'SettingsDashboard');
const ProTradingSuiteModal = lazyWithRetry(() => import('./components/Bots/ProTradingSuiteModal').then((m) => ({ default: m.ProTradingSuiteModal })), 'ProTradingSuiteModal');
const GeminiCopilotModal = lazyWithRetry(() => import('./components/AI/GeminiCopilotModal').then((m) => ({ default: m.GeminiCopilotModal })), 'GeminiCopilotModal');
const AiAssistantLaunchView = lazyWithRetry(() => import('./components/AI/AiAssistantLaunchView').then((m) => ({ default: m.AiAssistantLaunchView })), 'AiAssistantLaunchView');
const WalletDashboard = lazyWithRetry(() => import('./components/Wallet/WalletDashboard').then((m) => ({ default: m.WalletDashboard })), 'WalletDashboard');
const Mt5BotWorkspace = lazyWithRetry(() => import('./components/Platforms/Mt5BotWorkspace').then((m) => ({ default: m.Mt5BotWorkspace })), 'Mt5BotWorkspace');
const BinaryBotWorkspace = lazyWithRetry(() => import('./components/Platforms/BinaryBotWorkspace').then((m) => ({ default: m.BinaryBotWorkspace })), 'BinaryBotWorkspace');
const ProfitDashboard = lazyWithRetry(() => import('./components/Profit/ProfitDashboard').then((m) => ({ default: m.ProfitDashboard })), 'ProfitDashboard');
const StrategyEffectivenessDashboard = lazyWithRetry(() => import('./components/Bots/StrategyEffectivenessDashboard').then((m) => ({ default: m.StrategyEffectivenessDashboard })), 'StrategyEffectivenessDashboard');
const CoinScannerSingleBotWorkspace = lazyWithRetry(() => import('./components/ScannerBot/CoinScannerSingleBotWorkspace').then((m) => ({ default: m.CoinScannerSingleBotWorkspace })), 'CoinScannerSingleBotWorkspace');
const HelpSupportDashboard = lazyWithRetry(() => import('./components/Support/HelpSupportDashboard').then((m) => ({ default: m.HelpSupportDashboard })), 'HelpSupportDashboard');
const AddPairModal = lazyWithRetry(() => import('./components/Home/AddPairModal').then((m) => ({ default: m.AddPairModal })), 'AddPairModal');
const NewsDetailModal = lazyWithRetry(() => import('./components/News/NewsDetailModal').then((m) => ({ default: m.NewsDetailModal })), 'NewsDetailModal');
const NewsDrawerModal = lazyWithRetry(() => import('./components/News/NewsDrawerModal').then((m) => ({ default: m.NewsDrawerModal })), 'NewsDrawerModal');
const ReferralDashboardModal = lazyWithRetry(() => import('./components/Referral/ReferralDashboardModal').then((m) => ({ default: m.ReferralDashboardModal })), 'ReferralDashboardModal');
const CommunityFeedDashboard = lazyWithRetry(() => import('./components/Community/CommunityFeedDashboard').then((m) => ({ default: m.CommunityFeedDashboard })), 'CommunityFeedDashboard');
const SuperAdminPanel = lazyWithRetry(() => import('./components/Admin/SuperAdminPanel').then((m) => ({ default: m.SuperAdminPanel })), 'SuperAdminPanel');
const TournamentHub = lazyWithRetry(() => import('./components/Tournaments/TournamentHub').then((m) => ({ default: m.TournamentHub })), 'TournamentHub');
import {
  BotSubMode,
  ExternalPlatformId,
  ExternalPlatformsState,
  ExternalTradeRecord,
  SidebarSectionId,
} from './types/navigation';
import {
  buildConsolidatedProfitSummary,
  closeMt5Trade,
  loadExternalPlatformsState,
  roundAmount,
  saveExternalPlatformsState,
  settleBinaryTrade,
} from './services/externalPlatformService';
import {
  getLastBackgroundTickTime,
  saveLastBackgroundTickTime,
  calculateMissedTickCycles,
} from './services/backgroundTradeService';

import { 
  Mode, 
  BotStatus, 
  CryptoTicker, 
  BotModel, 
  BotConfig,
  Order, 
  OrderSide,
  DemoApiKey, 
  ExchangeKeyConfig, 
  UserProfile, 
  DailyLossProtection,
  CryptoNewsItem,
  StrategyType,
  FirebaseUserAccount,
  AdminAuditLogRecord,
  PaymentWalletMethod,
  ExchangeTransferRecord,
  ExchangeLiveAccountSummary,
  AiBotDraft,
  WalletAccount,
  AutoSpotCandidate,
  AutoSpotPilotConfig,
  AutoFuturesCandidate,
  AutoFuturesPilotConfig,
  RealMarketAnalysisResult,
  OrderBookSnapshot,
  BookTickerQuote,
  IsolatedTestWalletState,
  EmotionalFilterConfig,
  SharedBotStrategy,
  PlatformProgramConfig,
  TournamentRecord,
  TournamentEntryRecord,
} from './types/trading';
import {
  DEFAULT_PLATFORM_CONFIG,
  subscribeToPlatformConfig,
} from './services/platformConfigService';
import { computeTraderTournamentPerformance } from './services/tournamentService';
import {
  fetchUserTournamentEntry,
  subscribeToTournaments,
  syncTournamentEntryScoreInFirestore,
} from './services/tournamentFirestoreService';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './services/firebase';
import {
  DUPLICATE_EMAIL_ERROR_CODE,
  DuplicateEmailRegistrationError,
  ensureUserDocument,
  getCachedVerifiedUserAccount,
  reconcileLegacyEmailLocks,
  subscribeToCurrentUser,
  subscribeToAllUsers,
  subscribeToAuditLogs,
  subscribeToEmailLocks,
  subscribeToMyReferrals,
  logoutAccount,
  syncApprovedUserBalances,
} from './services/authService';
import {
  subscribeToUserWallets,
  subscribeToUserTransfers,
} from './services/walletService';
import {
  createTradingSyncTracker,
  deleteAllTradingBotsFromFirestore,
  deleteRegularTradingOrdersFromFirestore,
  deleteSingleTradingOrderFromFirestore,
  deleteTradingBotFromFirestore,
  deleteTradingBotsBatchFromFirestore,
  isOrderClearedByCutoff,
  IsolatedTestWalletFirestoreDoc,
  mergeBotsById,
  mergeNotificationPrefs,
  mergeOrdersById,
  mergeTestWalletStates,
  subscribeToUserIsolatedTestWallet,
  subscribeToUserNotificationPrefs,
  subscribeToUserTradingBots,
  subscribeToUserTradingOrders,
  syncIsolatedTestWalletToFirestore,
  syncNotificationPrefsToFirestore,
  syncTradingBotsToFirestore,
  syncTradingOrdersToFirestore,
  syncWalletSnapshotToFirestore,
  TradingSyncTracker,
} from './services/tradingFirestoreService';
import {
  deleteBotsOnServerRunner,
  fetchServerAutoRunnerState,
  ServerRunnerClientState,
  syncServerAutoRunner,
} from './services/serverRunnerClient';
import { formatColomboTime, getActiveTimeZone, setActiveTimeZone, toUtcIso } from './services/dateTimeService';
import {
  incrementSharedStrategyCopyCountInFirestore,
  publishSharedStrategyToFirestore,
  subscribeToPublicSharedStrategies,
  unpublishSharedStrategyFromFirestore,
} from './services/copyTradingFirestoreService';
import { AuthScreen } from './components/Auth/AuthScreen';
import { INITIAL_TICKERS, fetchRealCandles } from './services/marketData';
import { analyzeRealMarket } from './services/realMarketAnalysisEngine';
import {
  fetchBinanceBookTicker,
  fetchLiveOrderBook,
  fetchLiveSpotOrderBookResult,
} from './services/realMarketFeedService';
import {
  executeSpotOrderAgainstBook,
  SpotOrderRequest,
} from './services/spotOrderBookExecutionEngine';
import { storage } from './services/storage';
import { newsService } from './services/newsService';
import {
  DEFAULT_MAX_OPEN_POSITIONS,
  checkSpotOnlyExecutionEligibility,
  evaluateBotMarketTick,
  executeQuickSellForSpotBot,
  generateInitialGridOrders,
  getAvailableAssetQty,
  manuallyCancelBotOrder,
  normalizeDailyLossProtection,
  isSpotBotNeedsProfitOptimization,
  optimizeSpotBotsForProfit,
  reconcileDailyLossCircuitBreaker,
  reconstructSpotHoldingsFromOrders,
  recordLossOnProtection,
  recordWinOnProtection,
  resumeCircuitBreakerBots,
  toggleBotManualPause,
  triggerCircuitBreakerOnBots,
  validateSpotSellOrder,
} from './services/botExecutionEngine';
import {
  adjustWalletCash,
  bootstrapWalletAccount,
  calculateWalletEquitySummary,
  cancelBuyOrderReservation,
  cancelSellOrderReservation,
  executeSpotBuy,
  executeSpotSell,
  formatCurrency,
  getWalletNetInvestedUsdt,
  liquidateSpotHoldingsToUsdt,
  reconcileMissingSpotBuyFillEntries,
  reconcileOrphanedWalletLocks,
  reconcileSpotWalletWithOpenBots,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
  roundDec,
} from './services/walletAccountingEngine';
import {
  fetchRealExchangeAccount,
  hasRealExchangeCredentials,
  submitRealExchangeOrder,
} from './services/exchangeExecutionService';
import {
  fetchAutoSpotOpportunities,
  selectAutoSpotDeploymentBatch,
} from './services/spotAutoScanner';
import {
  canLaunchAutoFuturesPilot,
  fetchAutoFuturesOpportunities,
  selectAutoFuturesDeploymentBatch,
} from './services/futuresAutoScanner';
import {
  DEFAULT_FUTURES_PAPER_BALANCE,
  calculateFuturesPaperAccountSummary,
  calculateFuturesTargetPrices,
  checkFuturesPaperEligibility,
  enforceFuturesConfigSafety,
  evaluateFuturesPaperBotTick,
  executeQuickExitForFuturesBot,
  isFuturesMultiTpActive,
  optimizeFuturesBotsForProfit,
  reconcileFuturesPaperPortfolio,
  repairBotsRiskRewardList,
} from './services/futuresPaperEngine';
import {
  clearTestWalletSafetyPause,
  evaluateTestWalletTick,
  loadOrCreateIsolatedTestWallet,
  resetIsolatedTestWallet,
  toggleTestWalletBot,
} from './services/testWalletService';
import {
  TelegramAlertEventType,
  TelegramAlertLogEntry,
  detectSignificantPriceMoves,
  formatBinarySettlementTelegramMessage,
  formatBotStoppedTelegramMessage,
  formatMorningGreetingTelegramMessage,
  formatPriceMoveTelegramMessage,
  formatTradeTelegramMessage,
  getMorningScheduleState,
  isTelegramConfigured,
  normalizeTelegramBotToken,
  normalizeTelegramChatId,
  sendTelegramAlert,
  shouldDispatchTelegramEvent,
  shouldSendMorningGreetingNow,
  shouldSendPreSignalMorningGreeting,
} from './services/telegramService';
import {
  assessMarketPanicState,
  buildPanicGuardedBotForTick,
  isPanicPausedBot,
  normalizeEmotionalFilterConfig,
  shouldAutoResumePanicPausedBot,
} from './services/emotionalFilterService';
import { loadScannerSingleBotState } from './services/scannerSingleBotEngine';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<FirebaseUserAccount | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);
  const preserveAccountErrorRef = useRef<string | null>(null);
  const reconciledEmailLocksSignatureRef = useRef<string>('');
  const [adminUsers, setAdminUsers] = useState<FirebaseUserAccount[]>([]);
  const [emailLocks, setEmailLocks] = useState<import('./types/trading').EmailRegistrationLockRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [wallets, setWallets] = useState<PaymentWalletMethod[]>([]);
  const [transfers, setTransfers] = useState<ExchangeTransferRecord[]>([]);
  const [sharedStrategies, setSharedStrategies] = useState<SharedBotStrategy[]>([]);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const joinedTournamentEntriesRef = useRef<Map<string, TournamentEntryRecord>>(new Map());
  const lastTournamentSyncRef = useRef<Map<string, { sig: string; at: number }>>(new Map());
  const [platformConfig, setPlatformConfig] = useState<PlatformProgramConfig>(DEFAULT_PLATFORM_CONFIG);
  const platformConfigRef = useRef<PlatformProgramConfig>(platformConfig);
  useEffect(() => {
    platformConfigRef.current = platformConfig;
  }, [platformConfig]);

  const isAccountApproved = Boolean(
    firebaseUser &&
    firebaseUser.emailVerified &&
    userAccount &&
    userAccount.accountStatus === 'APPROVED'
  );

  const [activeTab, setActiveTab] = useState<'home' | 'bots' | 'education' | 'demo-api' | 'history' | 'settings'>('home');
  const [sidebarSection, setSidebarSection] = useState<SidebarSectionId>('dashboard');
  const [sidebarSubMode, setSidebarSubMode] = useState<BotSubMode>('PAPER');
  const [botMarketScope, setBotMarketScope] = useState<'ALL' | 'FUTURES' | 'SPOT'>('ALL');
  const [historyMarketScope, setHistoryMarketScope] = useState<'ALL' | 'FUTURES' | 'SPOT'>('ALL');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState(false);
  const [externalPlatforms, setExternalPlatforms] = useState<ExternalPlatformsState>(() =>
    loadExternalPlatformsState()
  );
  const [requestedSettingsTab, setRequestedSettingsTab] = useState<'profile' | 'wallet' | 'super-admin' | 'referrals' | 'exchanges' | 'risk' | 'notifications' | undefined>(undefined);
  const [mode, setMode] = useState<Mode>(() => storage.getMode());

  // Non-destructive localStorage backups before Step 2 / Step 3 / Step 4 runtime initializes
  useEffect(() => {
    storage.createBackup();
    storage.createStep3Backup();
    storage.createStep4Backup();
  }, []);

  // Persistence State
  const [profile, setProfile] = useState<UserProfile>(() => storage.getProfile());
  const [bots, setBots] = useState<BotModel[]>(() => {
    const deletedBotIds = storage.getDeletedBotIds();
    const rawLoaded = storage.getBots();
    const loaded = rawLoaded.filter((b) => !deletedBotIds.has(b.id));
    const { bots: repaired, repairedCount } = repairBotsRiskRewardList(loaded);
    if (repairedCount > 0 || loaded.length !== rawLoaded.length) {
      storage.saveBots(repaired);
    }
    return repaired;
  });
  const [orders, setOrders] = useState<Order[]>(() => {
    const deletedIds = storage.getDeletedOrderIds();
    const clearedMap = storage.getHistoryClearedMap();
    return storage
      .getOrders()
      .filter((o) => !deletedIds.has(o.id) && !isOrderClearedByCutoff(o, clearedMap));
  });

  // One-time startup reconciliation of cached Paper Futures duplicates, missing Spot BUY deductions, timezone, & new-day loss reset
  useEffect(() => {
    const curProf = profileRef.current;
    const activeTz = setActiveTimeZone(curProf.timezone);
    const futRec = reconcileFuturesPaperPortfolio({
      bots: botsRef.current,
      orders: ordersRef.current,
      profile: curProf,
    });
    if (futRec.removedDuplicateOrderIds.length > 0) {
      futRec.removedDuplicateOrderIds.forEach((id) => locallyDeletedOrderIdsRef.current.add(id));
      storage.addDeletedOrderIds(futRec.removedDuplicateOrderIds, firebaseUser?.uid);
    }
    const cbStartupRec = reconcileDailyLossCircuitBreaker({
      bots: futRec.bots,
      protection: curProf.dailyLossProtection,
      orders: futRec.orders,
      fallbackMode: modeRef.current,
      timeZone: activeTz,
      profile: curProf,
    });
    const baseBots = cbStartupRec.bots;
    const baseOrders = futRec.orders;
    if (futRec.changed || cbStartupRec.botsChanged) {
      botsRef.current = baseBots;
      setBots(baseBots);
      storage.saveBots(baseBots);
    }
    if (futRec.changed) {
      ordersRef.current = baseOrders;
      setOrders(baseOrders);
      storage.saveOrders(baseOrders);
    }
    const updatedProfBase: UserProfile = {
      ...curProf,
      timezone: activeTz,
      dailyLossProtection: cbStartupRec.protection,
      futuresPaperBalance: futRec.futuresPaperBalance,
      futuresPaperInitialBalance: futRec.futuresPaperInitialBalance,
    };
    const nextDemoWallets = { ...(updatedProfBase.wallets || {}) };
    const nextDemoHoldings = { ...(updatedProfBase.spotHoldings || {}) };
    let dummyCleaned = false;
    const currentStoredKeys = storage.getExchangeKeys();
    const hasRealDemoKey = currentStoredKeys.some(
      (k) => hasRealExchangeCredentials(k) && k.isTestnet
    );
    const hasRealLiveKey = currentStoredKeys.some(
      (k) => hasRealExchangeCredentials(k) && !k.isTestnet
    );
    const hasDemoActivity =
      baseBots.some((b) => b.mode === 'DEMO') ||
      baseOrders.some((o) => o.mode === 'DEMO');
    const hasLiveActivity =
      baseBots.some((b) => b.mode === 'LIVE') ||
      baseOrders.some((o) => o.mode === 'LIVE');

    if (!hasRealDemoKey && !hasDemoActivity && (updatedProfBase.demoBalance === 32450.2 || updatedProfBase.demoBalance === 50000 || nextDemoWallets.DEMO || nextDemoHoldings.DEMO)) {
      updatedProfBase.demoBalance = 0;
      delete nextDemoWallets.DEMO;
      delete nextDemoHoldings.DEMO;
      dummyCleaned = true;
    }
    if (!hasRealLiveKey && !hasLiveActivity && (updatedProfBase.liveBalance === 12500 || updatedProfBase.liveBalance === 50000 || nextDemoWallets.LIVE || nextDemoHoldings.LIVE)) {
      updatedProfBase.liveBalance = 0;
      delete nextDemoWallets.LIVE;
      delete nextDemoHoldings.LIVE;
      dummyCleaned = true;
    }
    const dummyCleanupKey = 'auvyq_demo_live_dummy_cleaned_v2';
    if (typeof localStorage !== 'undefined' && !localStorage.getItem(dummyCleanupKey)) {
      storage.saveExchangeKeys(currentStoredKeys);
      storage.saveDemoApiKeys(storage.getDemoApiKeys());
      localStorage.setItem(dummyCleanupKey, '1');
    }

    const prevW = nextDemoWallets.PAPER;
    const rawSpotWallet = ensureModeWallet(updatedProfBase, 'PAPER', baseBots, baseOrders);
    const orphanRec = reconcileOrphanedWalletLocks(rawSpotWallet, baseBots, {
      releaseAllUnbackedReservations: true,
    });
    const recSpotWallet = orphanRec.wallet;
    const spotChanged =
      !prevW ||
      orphanRec.changed ||
      Math.abs((prevW.availableUsdt ?? 0) - recSpotWallet.availableUsdt) > 0.009 ||
      (recSpotWallet.ledger?.length || 0) !== (prevW.ledger?.length || 0);
    if (futRec.changed || spotChanged || cbStartupRec.protectionChanged || curProf.timezone !== activeTz || dummyCleaned) {
      const nextProf: UserProfile = {
        ...updatedProfBase,
        paperBalance: roundDec(recSpotWallet.availableUsdt, 2),
        wallets: {
          ...nextDemoWallets,
          PAPER: recSpotWallet,
        },
        spotHoldings: {
          ...nextDemoHoldings,
          PAPER: recSpotWallet.holdings,
        },
      };
      profileRef.current = nextProf;
      setProfile(nextProf);
      storage.saveProfile(nextProf);
    }
  }, []);
  const [testWalletState, setTestWalletState] = useState<IsolatedTestWalletState>(() =>
    loadOrCreateIsolatedTestWallet()
  );
  const [demoKeys, setDemoKeys] = useState<DemoApiKey[]>(() => storage.getDemoApiKeys());
  const [exchangeKeys, setExchangeKeys] = useState<ExchangeKeyConfig[]>(() => storage.getExchangeKeys());

  // Tickers persistent state from storage (supports user-added Binance pairs)
  const [tickers, setTickers] = useState<CryptoTicker[]>(() => storage.getTickers());

  // Auto-Trading & Dynamic Execution Engine state
  const [isAutoTradeEnabled, setIsAutoTradeEnabled] = useState<boolean>(true);

  // Refs to avoid timer starvation and stale closures in setInterval callbacks
  const botsRef = useRef<BotModel[]>(bots);
  const ordersRef = useRef<Order[]>(orders);
  const testWalletRef = useRef<IsolatedTestWalletState>(testWalletState);
  const tickersRef = useRef<CryptoTicker[]>(tickers);
  const profileRef = useRef<UserProfile>(profile);
  const modeRef = useRef<Mode>(mode);
  const autoTradeRef = useRef<boolean>(isAutoTradeEnabled);
  const exchangeKeysRef = useRef<ExchangeKeyConfig[]>(exchangeKeys);
  const explicitlyClearedExchangeKeysRef = useRef<boolean>(false);
  const pendingExchangeBotIdsRef = useRef<Set<string>>(new Set());
  const liveTickerInFlightRef = useRef<boolean>(false);
  const lastTickerPersistAtRef = useRef<number>(0);
  const chartAnalysisCacheRef = useRef<Map<string, { analysis: RealMarketAnalysisResult; fetchedAt: number }>>(new Map());
  const chartAnalysisInFlightRef = useRef<Set<string>>(new Set());
  const orderBooksBySymbolRef = useRef<Map<string, OrderBookSnapshot>>(new Map());
  const bookTickersBySymbolRef = useRef<Map<string, BookTickerQuote>>(new Map());
  const futuresFundingRatesRef = useRef<Map<string, number>>(new Map());
  const lastFundingRatesFetchAtRef = useRef<number>(0);
  const [telegramAlertLog, setTelegramAlertLog] = useState<TelegramAlertLogEntry[]>([]);
  const priceAlertBaselinesRef = useRef<Map<string, number>>(new Map());
  const priceAlertLastSentRef = useRef<Map<string, number>>(new Map());
  const sentTelegramKeysRef = useRef<Set<string>>(new Set());
  const morningGreetingPromiseRef = useRef<Promise<void> | null>(null);
  const lastTelegramErrorToastAtRef = useRef<number>(0);

  const recordTelegramLogEntry = (entry: TelegramAlertLogEntry) => {
    setTelegramAlertLog((prev) => [entry, ...prev].slice(0, 20));
  };

  const dispatchMorningGreetingIfDue = async (preSignalMode: boolean): Promise<void> => {
    if (morningGreetingPromiseRef.current) {
      await morningGreetingPromiseRef.current;
      return;
    }
    const curProf = profileRef.current;
    const notifs = curProf?.notifications;
    if (!notifs || notifs.telegramEnabled === false || notifs.morningGreetingEnabled === false) return;
    const scannerTokenFallback = normalizeTelegramBotToken(
      loadScannerSingleBotState(firebaseUser?.uid)?.telegramChannel?.botToken
    );
    const token = normalizeTelegramBotToken(notifs?.telegramBotToken) || scannerTokenFallback;
    const chatId = normalizeTelegramChatId(notifs?.telegramChatId);
    if (!token || !chatId) return;

    const schedule = getMorningScheduleState(Date.now());
    const lockKey = `morning_${schedule.dateKey}`;
    if (sentTelegramKeysRef.current.has(lockKey)) return;

    const isDue = preSignalMode
      ? shouldSendPreSignalMorningGreeting(
          notifs?.morningGreetingEnabled,
          notifs?.lastMorningGreetingDate,
          schedule.dateKey,
          schedule.isPreNoon
        )
      : shouldSendMorningGreetingNow(
          {
            ...notifs,
            telegramBotToken: token,
            telegramChatId: chatId,
          },
          schedule.dateKey,
          schedule.isMorningWindow
        );

    if (!isDue) return;

    sentTelegramKeysRef.current.add(lockKey);

    const htmlMsg = formatMorningGreetingTelegramMessage(curProf.language || 'en');
    const task = (async () => {
      try {
        const res = await sendTelegramAlert({
          botToken: token,
          chatId,
          message: htmlMsg,
        });
        if (!res.success) {
          sentTelegramKeysRef.current.delete(lockKey);
        } else {
          const latestProf = profileRef.current;
          if (latestProf?.notifications?.lastMorningGreetingDate !== schedule.dateKey) {
            const updatedProfile: UserProfile = {
              ...latestProf,
              notifications: {
                ...latestProf.notifications,
                lastMorningGreetingDate: schedule.dateKey,
              },
            };
            profileRef.current = updatedProfile;
            handleSaveProfile(updatedProfile);
          }
          if (preSignalMode) {
            await new Promise((r) => window.setTimeout(r, 350));
          }
        }
        recordTelegramLogEntry({
          id: `tg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString(),
          eventType: 'MORNING_GREETING',
          subject: 'Daily Morning Greeting',
          status: res.success ? 'SENT' : 'FAILED',
          detail: res.success ? 'Delivered to Telegram' : res.error,
        });
      } finally {
        morningGreetingPromiseRef.current = null;
      }
    })();

    morningGreetingPromiseRef.current = task;
    await task;
  };

  const dispatchRealtimeTelegramAlert = (
    eventType: TelegramAlertEventType,
    subject: string,
    htmlMessage: string,
    dedupeKey?: string
  ) => {
    const notifs = profileRef.current?.notifications;
    if (!shouldDispatchTelegramEvent(notifs, eventType)) return;
    if (dedupeKey) {
      if (sentTelegramKeysRef.current.has(dedupeKey)) return;
      sentTelegramKeysRef.current.add(dedupeKey);
      if (sentTelegramKeysRef.current.size > 300) {
        const firstKey = sentTelegramKeysRef.current.values().next().value;
        if (firstKey) sentTelegramKeysRef.current.delete(firstKey);
      }
    }
    const token = normalizeTelegramBotToken(notifs?.telegramBotToken);
    const chatId = normalizeTelegramChatId(notifs?.telegramChatId);
    if (!token || !chatId) return;

    void (async () => {
      if (eventType !== 'MORNING_GREETING' && eventType !== 'ERROR') {
        await dispatchMorningGreetingIfDue(true);
      }

      const res = await sendTelegramAlert({
        botToken: token,
        chatId,
        message: htmlMessage,
      });
      if (!res.success && dedupeKey) {
        sentTelegramKeysRef.current.delete(dedupeKey);
      }
      if (!res.success) {
        const nowTs = Date.now();
        if (nowTs - lastTelegramErrorToastAtRef.current >= 30_000) {
          lastTelegramErrorToastAtRef.current = nowTs;
          showToast(`⚠️ Telegram Alert Failed: ${res.error || 'Check Bot Token & Chat ID in Settings'}`);
        }
      }
      recordTelegramLogEntry({
        id: `tg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        eventType,
        subject,
        status: res.success ? 'SENT' : 'FAILED',
        detail: res.success ? 'Delivered to Telegram' : res.error,
      });
    })();
  };

  useEffect(() => { botsRef.current = bots; }, [bots]);
  useEffect(() => { ordersRef.current = orders; }, [orders]);
  useEffect(() => { testWalletRef.current = testWalletState; }, [testWalletState]);
  useEffect(() => { tickersRef.current = tickers; }, [tickers]);
  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { autoTradeRef.current = isAutoTradeEnabled; }, [isAutoTradeEnabled]);
  useEffect(() => { exchangeKeysRef.current = exchangeKeys; }, [exchangeKeys]);

  const approvedRef = useRef<boolean>(isAccountApproved);
  useEffect(() => { approvedRef.current = isAccountApproved; }, [isAccountApproved]);

  const tradingSyncTrackerRef = useRef<TradingSyncTracker>(createTradingSyncTracker());
  const locallyDeletedBotIdsRef = useRef<Set<string>>(storage.getDeletedBotIds());
  const locallyDeletedOrderIdsRef = useRef<Set<string>>(storage.getDeletedOrderIds());
  const historyClearedAtRef = useRef<Partial<Record<'ALL' | Mode, number>>>(storage.getHistoryClearedMap());
  const cloudTestWalletDocRef = useRef<IsolatedTestWalletFirestoreDoc | null>(null);
  const cloudTestOrdersRef = useRef<Order[]>([]);
  const knownServerRevisionRef = useRef<number>(0);
  const cachedIdTokenRef = useRef<string | null>(null);
  const serverPullInFlightRef = useRef<boolean>(false);
  const initialServerPullCompletedRef = useRef<boolean>(false);
  const hasExplicitLocalBotsRef = useRef<boolean>(storage.hasExplicitBotsState());
  const hadCloudBotsThisSessionRef = useRef<boolean>(false);

  const findExchangeKeyForExecution = (
    keys: ExchangeKeyConfig[],
    targetMode: Mode,
    marketType: 'SPOT' | 'FUTURES'
  ): ExchangeKeyConfig | null => {
    if (targetMode === 'PAPER') return null;
    const wantTestnet = targetMode === 'DEMO';
    const candidates = keys.filter(
      (k) => hasRealExchangeCredentials(k) && k.isTestnet === wantTestnet
    );
    if (candidates.length === 0) return null;
    const capable = candidates.find((k) =>
      marketType === 'FUTURES'
        ? k.canTradeFutures === true || k.marketType === 'FUTURES'
        : k.canTradeSpot === true || k.marketType === 'SPOT'
    );
    return capable || null;
  };

  // Subscribe to global Super Admin referral & bot payment offer config (PII-free)
  useEffect(() => {
    const unsubConfig = subscribeToPlatformConfig(
      (cfg) => setPlatformConfig(cfg),
      () => {}
    );
    return () => unsubConfig();
  }, []);

  // Firebase Auth & Account Lifecycle Listener
  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;
    let accountLoadingFailsafe: ReturnType<typeof setTimeout> | null = null;
    let authSettled = false;
    const authInitFailsafe = setTimeout(() => {
      if (!authSettled) {
        setAuthReady(true);
        setAccountLoading(false);
      }
    }, 2500);

    const clearAccountLoadingFailsafe = () => {
      if (accountLoadingFailsafe) {
        clearTimeout(accountLoadingFailsafe);
        accountLoadingFailsafe = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      authSettled = true;
      clearTimeout(authInitFailsafe);
      clearAccountLoadingFailsafe();
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setFirebaseUser(fbUser);
      setAuthReady(true);

      if (!fbUser) {
        setUserAccount(null);
        if (preserveAccountErrorRef.current) {
          const kept = preserveAccountErrorRef.current;
          preserveAccountErrorRef.current = null;
          setAccountError(kept);
        } else {
          setAccountError(null);
        }
        setAdminUsers([]);
        setEmailLocks([]);
        setAuditLogs([]);
        setAccountLoading(false);
        return;
      }

      if (!fbUser.emailVerified) {
        setUserAccount(null);
        setAccountError(null);
        setAccountLoading(false);
        return;
      }

      // Fast verified session hydration while live Firestore listener reconciles immediately
      const cachedAccount = getCachedVerifiedUserAccount(fbUser.uid, fbUser.email);
      if (cachedAccount) {
        setUserAccount(cachedAccount);
        setAccountLoading(false);
      } else {
        setAccountLoading(true);
        accountLoadingFailsafe = setTimeout(() => {
          setAccountLoading(false);
        }, 3500);
      }
      setAccountError(null);

      // Attach live user listener immediately so Firestore IndexedDB cache resolves right away
      // without blocking on ensureUserDocument server round-trips.
      unsubUserDoc = subscribeToCurrentUser(
        fbUser.uid,
        (account) => {
          if (account) {
            clearAccountLoadingFailsafe();
            setUserAccount(account);
            setAccountError(null);
            setAccountLoading(false);
            const cur = profileRef.current;
            const hasRealDemoKeyCloud = exchangeKeysRef.current.some(
              (k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet)
            );
            const hasRealLiveKeyCloud = exchangeKeysRef.current.some(
              (k) => hasRealExchangeCredentials(k) && !Boolean(k.isTestnet)
            );
            const hasDemoActivityCloud =
              botsRef.current.some((b) => b.mode === 'DEMO') ||
              ordersRef.current.some((o) => o.mode === 'DEMO');
            const hasLiveActivityCloud =
              botsRef.current.some((b) => b.mode === 'LIVE') ||
              ordersRef.current.some((o) => o.mode === 'LIVE');

            const shouldZeroLocalDemo =
              !hasRealDemoKeyCloud &&
              !hasDemoActivityCloud &&
              (cur.demoBalance === 32450.2 || cur.demoBalance === 50000);
            const shouldZeroLocalLive =
              !hasRealLiveKeyCloud &&
              !hasLiveActivityCloud &&
              (cur.liveBalance === 12500 || cur.liveBalance === 50000);
            const nextDemoBal = shouldZeroLocalDemo ? 0 : (cur.demoBalance ?? 0);
            const nextLiveBal = shouldZeroLocalLive ? 0 : (cur.liveBalance ?? 0);

            const nextName = account.displayName || cur.name;
            const nextEmail = account.email || cur.email;
            const nextReferral = account.referralCode || cur.referralCode;
            if (
              nextName !== cur.name ||
              nextEmail !== cur.email ||
              nextReferral !== cur.referralCode ||
              shouldZeroLocalDemo ||
              shouldZeroLocalLive
            ) {
              const updated: UserProfile = {
                ...cur,
                name: nextName,
                email: nextEmail,
                referralCode: nextReferral,
                demoBalance: nextDemoBal,
                liveBalance: nextLiveBal,
              };
              profileRef.current = updated;
              setProfile(updated);
              storage.saveProfile(updated);
            }
            const hasDummyCloudDemo =
              !hasRealDemoKeyCloud &&
              !hasDemoActivityCloud &&
              (account.demoBalance === 32450.2 || account.demoBalance === 50000);
            const hasDummyCloudLive =
              !hasRealLiveKeyCloud &&
              !hasLiveActivityCloud &&
              (account.liveBalance === 12500 || account.liveBalance === 50000);
            if (
              account.accountStatus === 'APPROVED' &&
              (hasDummyCloudDemo || hasDummyCloudLive)
            ) {
              void syncApprovedUserBalances(fbUser.uid, {
                displayName: nextName,
                paperBalance: cur.paperBalance,
                demoBalance: hasDummyCloudDemo ? 0 : nextDemoBal,
                liveBalance: hasDummyCloudLive ? 0 : nextLiveBal,
              }).catch(() => {});
            }
          }
        },
        (err) => {
          clearAccountLoadingFailsafe();
          setAccountError(err.message);
          setAccountLoading(false);
        }
      );

      try {
        const synced = await ensureUserDocument(fbUser);
        if (synced) {
          setUserAccount(synced);
        }
      } catch (err) {
        const anyErr = err as { code?: string; message?: string };
        const msg = err instanceof Error ? err.message : 'Unable to reach Firestore database.';
        if (
          err instanceof DuplicateEmailRegistrationError ||
          anyErr?.code === DUPLICATE_EMAIL_ERROR_CODE
        ) {
          preserveAccountErrorRef.current = msg;
          await logoutAccount().catch(() => {});
        }
        setAccountError(msg);
      } finally {
        clearAccountLoadingFailsafe();
        setAccountLoading(false);
      }
    });

    return () => {
      clearTimeout(authInitFailsafe);
      clearAccountLoadingFailsafe();
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  // Super Admin Real-Time Subscriptions & Approved User Referrals/Wallets/Trading Sync
  useEffect(() => {
    tradingSyncTrackerRef.current = createTradingSyncTracker();
    cloudTestWalletDocRef.current = null;
    cloudTestOrdersRef.current = [];
    const uidScope = firebaseUser?.uid;
    hasExplicitLocalBotsRef.current = storage.hasExplicitBotsState();
    hadCloudBotsThisSessionRef.current = false;
    locallyDeletedBotIdsRef.current = storage.getDeletedBotIds(uidScope);
    tradingSyncTrackerRef.current.deletedBotIds = new Set(locallyDeletedBotIdsRef.current);
    locallyDeletedOrderIdsRef.current = storage.getDeletedOrderIds(uidScope);
    historyClearedAtRef.current = storage.getHistoryClearedMap(uidScope);

    const prunedBots = botsRef.current.filter((b) => !locallyDeletedBotIdsRef.current.has(b.id));
    if (prunedBots.length !== botsRef.current.length) {
      botsRef.current = prunedBots;
      setBots(prunedBots);
      storage.saveBots(prunedBots);
    }
    const prunedOrders = ordersRef.current.filter(
      (o) =>
        !locallyDeletedOrderIdsRef.current.has(o.id) &&
        !isOrderClearedByCutoff(o, historyClearedAtRef.current)
    );
    if (prunedOrders.length !== ordersRef.current.length) {
      ordersRef.current = prunedOrders;
      setOrders(prunedOrders);
      storage.saveOrders(prunedOrders);
    }

    if (!firebaseUser || !firebaseUser.emailVerified || !userAccount || userAccount.accountStatus !== 'APPROVED') {
      knownServerRevisionRef.current = 0;
      initialServerPullCompletedRef.current = false;
      setAdminUsers([]);
      setEmailLocks([]);
      setAuditLogs([]);
      setWallets([]);
      setTransfers([]);
      setSharedStrategies([]);
      return;
    }

    const uid = firebaseUser.uid;
    const tracker = tradingSyncTrackerRef.current;
    const unsubs: (() => void)[] = [];

    if (userAccount.role === 'SUPER_ADMIN') {
      unsubs.push(
        subscribeToAllUsers((list) => {
          setAdminUsers(list);
          const sig = list.map((u) => `${u.uid}:${u.accountStatus}`).sort().join('|');
          if (sig && sig !== reconciledEmailLocksSignatureRef.current) {
            reconciledEmailLocksSignatureRef.current = sig;
            void reconcileLegacyEmailLocks(list).catch(() => {});
          }
        }),
        subscribeToEmailLocks((locks) => setEmailLocks(locks)),
        subscribeToAuditLogs((logs) => setAuditLogs(logs))
      );
    }

    unsubs.push(
      subscribeToUserWallets(uid, (items) => setWallets(items)),
      subscribeToUserTransfers(uid, (items) => setTransfers(items)),
      subscribeToMyReferrals(uid, (refs) => {
        if (refs.length > 0) {
          const prev = profileRef.current;
          const totalPts = refs.reduce(
            (acc, r) => acc + (r.pointsAwarded ?? platformConfigRef.current.pointsPerReferral),
            0
          );
          const totalUsdt = refs.reduce(
            (acc, r) => acc + (r.bonusUsdtAwarded ?? platformConfigRef.current.bonusUsdtPerReferral),
            0
          );
          const mapped = refs.map((r) => ({
            id: r.referralId,
            friendName: r.refereeName,
            friendEmail: r.refereeEmail,
            status: 'REGISTERED' as const,
            joinedDate: typeof r.createdAt?.toDate === 'function'
              ? r.createdAt.toDate().toISOString().split('T')[0]
              : new Date().toISOString().split('T')[0],
            pointsEarned: r.pointsAwarded,
            bonusUsdtEarned: r.bonusUsdtAwarded,
          }));
          const next: UserProfile = {
            ...prev,
            referralPoints: Math.max(prev.referralPoints || 0, totalPts),
            totalReferredUsers: Math.max(prev.totalReferredUsers || 0, refs.length),
            referralEarningsUsdt: Math.max(prev.referralEarningsUsdt || 0, totalUsdt),
            referralsList: mapped,
          };
          profileRef.current = next;
          setProfile(next);
          storage.saveProfile(next);
        }
      }),
      subscribeToUserTradingBots(
        uid,
        tracker,
        (cloudBots, meta) => {
          const deletedCloudIds = cloudBots
            .map((b) => b.id)
            .filter((id) => Boolean(id) && locallyDeletedBotIdsRef.current.has(id));
          if (deletedCloudIds.length > 0 && approvedRef.current && !meta?.fromCache) {
            void deleteTradingBotsBatchFromFirestore(uid, deletedCloudIds, tracker).catch(() => {});
          }
          const visibleCloudBots = cloudBots.filter(
            (b) => Boolean(b?.id) && !locallyDeletedBotIdsRef.current.has(b.id)
          );
          if (visibleCloudBots.length === 0) {
            if (hadCloudBotsThisSessionRef.current && !meta?.fromCache && botsRef.current.length > 0) {
              hasExplicitLocalBotsRef.current = true;
              botsRef.current = [];
              setBots([]);
              storage.saveBots([]);
            }
            return;
          }
          hadCloudBotsThisSessionRef.current = true;
          const localBaseBots = hasExplicitLocalBotsRef.current ? botsRef.current : [];
          hasExplicitLocalBotsRef.current = true;
          const merged = mergeBotsById(
            localBaseBots,
            visibleCloudBots,
            locallyDeletedBotIdsRef.current
          );
          const { bots: repairedMerged, repairedCount } = repairBotsRiskRewardList(merged);
          const cbRec = reconcileDailyLossCircuitBreaker({
            bots: repairedMerged,
            protection: profileRef.current.dailyLossProtection,
            orders: ordersRef.current,
            fallbackMode: modeRef.current,
            timeZone: profileRef.current.timezone || getActiveTimeZone(),
            profile: profileRef.current,
          });
          const normalizedMerged = cbRec.bots;
          if (
            cbRec.botsChanged ||
            repairedCount > 0 ||
            normalizedMerged.length !== botsRef.current.length ||
            JSON.stringify(normalizedMerged.map((b) => [b.id, b.tradesExecuted, b.status, b.startedAt, b.lastActivityAt, b.config?.takeProfitPercent, b.config?.stopLossPercent])) !==
              JSON.stringify(botsRef.current.map((b) => [b.id, b.tradesExecuted, b.status, b.startedAt, b.lastActivityAt, b.config?.takeProfitPercent, b.config?.stopLossPercent]))
          ) {
            botsRef.current = normalizedMerged;
            setBots(normalizedMerged);
            storage.saveBots(normalizedMerged);
          }
          if (cbRec.protectionChanged) {
            handleSaveProfile({
              ...profileRef.current,
              dailyLossProtection: cbRec.protection,
            });
          }
        },
        () => {}
      ),
      subscribeToUserTradingOrders(
        uid,
        tracker,
        ({ regularOrders, testWalletOrders }) => {
          if (regularOrders.length > 0) {
            const mergedOrders = mergeOrdersById(
              ordersRef.current,
              regularOrders,
              locallyDeletedOrderIdsRef.current,
              historyClearedAtRef.current
            );
            if (
              mergedOrders.length !== ordersRef.current.length ||
              mergedOrders.some((o, i) => o.status !== ordersRef.current[i]?.status)
            ) {
              ordersRef.current = mergedOrders;
              setOrders(mergedOrders);
              storage.saveOrders(mergedOrders);
            }
          }
          cloudTestOrdersRef.current = testWalletOrders;
          if (testWalletOrders.length > 0 || cloudTestWalletDocRef.current) {
            const mergedTest = mergeTestWalletStates(
              testWalletRef.current,
              cloudTestWalletDocRef.current,
              testWalletOrders
            );
            if (mergedTest !== testWalletRef.current) {
              testWalletRef.current = mergedTest;
              setTestWalletState(mergedTest);
              storage.saveTestWalletState(mergedTest);
            }
          }
        },
        () => {}
      ),
      subscribeToUserIsolatedTestWallet(
        uid,
        tracker,
        (cloudTestDoc) => {
          cloudTestWalletDocRef.current = cloudTestDoc;
          if (!cloudTestDoc && cloudTestOrdersRef.current.length === 0) return;
          const mergedTest = mergeTestWalletStates(
            testWalletRef.current,
            cloudTestDoc,
            cloudTestOrdersRef.current
          );
          if (mergedTest !== testWalletRef.current) {
            testWalletRef.current = mergedTest;
            setTestWalletState(mergedTest);
            storage.saveTestWalletState(mergedTest);
          }
        },
        () => {}
      ),
      subscribeToPublicSharedStrategies(
        (items) => setSharedStrategies(items),
        () => {}
      ),
      subscribeToUserNotificationPrefs(
        uid,
        tracker,
        (cloudPrefDoc) => {
          if (!cloudPrefDoc) return;
          const prev = profileRef.current;
          const mergedNotif = mergeNotificationPrefs(prev.notifications, cloudPrefDoc);
          if (JSON.stringify(mergedNotif) === JSON.stringify(prev.notifications)) {
            return;
          }
          const next: UserProfile = { ...prev, notifications: mergedNotif };
          profileRef.current = next;
          setProfile(next);
          storage.saveProfile(next);
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, userAccount?.accountStatus, userAccount?.role]);

  // Debounced non-destructive Firestore synchronization for approved users (bots, orders, wallet snapshots & $100 TEST WALLET)
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) return;
    if (!initialServerPullCompletedRef.current && !hasExplicitLocalBotsRef.current) return;
    const uid = firebaseUser.uid;
    const tracker = tradingSyncTrackerRef.current;

    const timer = setTimeout(() => {
      if (initialServerPullCompletedRef.current || hasExplicitLocalBotsRef.current) {
        void syncTradingBotsToFirestore(uid, botsRef.current, tracker).catch(() => {});
      }
      void syncTradingOrdersToFirestore(uid, ordersRef.current, false, tracker).catch(() => {});
      void syncIsolatedTestWalletToFirestore(uid, testWalletRef.current, tracker).catch(() => {});
      void syncTradingOrdersToFirestore(uid, testWalletRef.current.orders, true, tracker).catch(() => {});

      for (const m of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
        const walletSnapshot = profileRef.current.wallets?.[m];
        if (walletSnapshot) {
          void syncWalletSnapshotToFirestore(uid, walletSnapshot, tracker).catch(() => {});
        }
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [firebaseUser?.uid, isAccountApproved, bots, orders, testWalletState, profile.wallets]);

  // Subscribe to public Trading Tournaments feed for approved users
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) {
      setTournaments([]);
      joinedTournamentEntriesRef.current.clear();
      lastTournamentSyncRef.current.clear();
      return;
    }
    const unsub = subscribeToTournaments(
      (items) => {
        setTournaments(items);
      },
      () => {}
    );
    return () => unsub();
  }, [firebaseUser?.uid, isAccountApproved]);

  // Keep local joined active tournament entry cache fresh & auto-sync live bot/order performance
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) return;
    const uid = firebaseUser.uid;
    const activeTournaments = tournaments.filter((t) => t.status === 'ACTIVE');
    if (activeTournaments.length === 0) {
      joinedTournamentEntriesRef.current.clear();
      return;
    }

    let cancelled = false;
    void (async () => {
      const results = await Promise.all(
        activeTournaments.map(async (t) => ({
          tournament: t,
          entry: await fetchUserTournamentEntry(t.tournamentId, uid).catch(() => null),
        }))
      );
      if (cancelled) return;

      const activeIds = new Set(activeTournaments.map((t) => t.tournamentId));
      for (const existingId of Array.from(joinedTournamentEntriesRef.current.keys())) {
        if (!activeIds.has(existingId)) {
          joinedTournamentEntriesRef.current.delete(existingId);
        }
      }

      const displayName = userAccount?.displayName || profileRef.current.name || 'AUVYQ Trader';
      for (const { tournament, entry } of results) {
        if (!entry) {
          joinedTournamentEntriesRef.current.delete(tournament.tournamentId);
          continue;
        }
        joinedTournamentEntriesRef.current.set(tournament.tournamentId, entry);

        const metrics = computeTraderTournamentPerformance({
          bots: botsRef.current,
          orders: ordersRef.current,
          mode: tournament.mode,
          marketScope: tournament.marketScope,
          tradingType: tournament.tradingType || 'ALL',
          baseline: entry,
        });
        const sig = `${metrics.realizedPnl}|${metrics.roiPercent}|${metrics.winRate}|${metrics.tradesCount}|${metrics.winCount}|${metrics.lossCount}|${metrics.activeBotsCount}|${metrics.bestPair}`;
        const prev = lastTournamentSyncRef.current.get(tournament.tournamentId);
        const now = Date.now();
        if (prev?.sig !== sig && (now - (prev?.at || 0) >= 8000 || metrics.tradesCount !== entry.tradesCount)) {
          lastTournamentSyncRef.current.set(tournament.tournamentId, { sig, at: now });
          void syncTournamentEntryScoreInFirestore({
            tournamentId: tournament.tournamentId,
            uid,
            displayName,
            metrics,
          }).catch(() => {});
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid, isAccountApproved, tournaments, userAccount?.displayName]);

  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) return;
    const uid = firebaseUser.uid;
    const activeTournaments = tournaments.filter((t) => t.status === 'ACTIVE');
    if (activeTournaments.length === 0 || joinedTournamentEntriesRef.current.size === 0) return;

    const timer = setTimeout(() => {
      const displayName = userAccount?.displayName || profileRef.current.name || 'AUVYQ Trader';
      for (const tournament of activeTournaments) {
        const entry = joinedTournamentEntriesRef.current.get(tournament.tournamentId);
        if (!entry) continue;
        const metrics = computeTraderTournamentPerformance({
          bots: botsRef.current,
          orders: ordersRef.current,
          mode: tournament.mode,
          marketScope: tournament.marketScope,
          tradingType: tournament.tradingType || 'ALL',
          baseline: entry,
        });
        const sig = `${metrics.realizedPnl}|${metrics.roiPercent}|${metrics.winRate}|${metrics.tradesCount}|${metrics.winCount}|${metrics.lossCount}|${metrics.activeBotsCount}|${metrics.bestPair}`;
        const prev = lastTournamentSyncRef.current.get(tournament.tournamentId);
        const now = Date.now();
        if (prev?.sig !== sig && (now - (prev?.at || 0) >= 8000 || metrics.tradesCount !== entry.tradesCount)) {
          lastTournamentSyncRef.current.set(tournament.tournamentId, { sig, at: now });
          void syncTournamentEntryScoreInFirestore({
            tournamentId: tournament.tournamentId,
            uid,
            displayName,
            metrics,
          }).catch(() => {});
        }
      }
    }, 1200);

    return () => clearTimeout(timer);
  }, [firebaseUser?.uid, isAccountApproved, bots, orders, tournaments, userAccount?.displayName]);

  // Modals state
  const [isQuickTradeOpen, setIsQuickTradeOpen] = useState(false);
  const [quickTradeInitialSide, setQuickTradeInitialSide] = useState<OrderSide>('BUY');
  const [isCreateBotOpen, setIsCreateBotOpen] = useState(false);
  const [isQuickBacktestOpen, setIsQuickBacktestOpen] = useState(false);
  const [isAutoSpotOpen, setIsAutoSpotOpen] = useState(false);
  const [isAutoFuturesOpen, setIsAutoFuturesOpen] = useState(false);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [aiPrefillRequest, setAiPrefillRequest] = useState<{ text: string; pair?: string; nonce: number } | null>(null);
  const [isAddPairOpen, setIsAddPairOpen] = useState(false);
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
  const [showProSuiteModal, setShowProSuiteModal] = useState(false);
  const [modalSymbol, setModalSymbol] = useState('BTC/USDT');
  const [aiBotDraft, setAiBotDraft] = useState<AiBotDraft | null>(null);
  const autoSpotInFlightRef = useRef<boolean>(false);
  const autoFuturesInFlightRef = useRef<boolean>(false);
  const [autoScanStats, setAutoScanStats] = useState<{
    scannedPairs: number;
    uptrendCount: number;
    lastScanTime?: string;
  } | null>(null);
  const [autoFuturesScanStats, setAutoFuturesScanStats] = useState<{
    scannedContracts: number;
    uptrendCount: number;
    lastScanTime?: string;
  } | null>(null);

  // Live Crypto News Updates State
  const [news, setNews] = useState<CryptoNewsItem[]>(() => newsService.getStoredNews());
  const newsRef = useRef<CryptoNewsItem[]>(news);
  newsRef.current = news;
  const lastPanicTelegramAtRef = useRef<number>(0);
  const [selectedNewsItem, setSelectedNewsItem] = useState<CryptoNewsItem | null>(null);
  const [isNewsDrawerOpen, setIsNewsDrawerOpen] = useState<boolean>(false);
  const [isNewsRefreshing, setIsNewsRefreshing] = useState<boolean>(false);
  const [liveNewsFeedsActive, setLiveNewsFeedsActive] = useState<string[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const newsSyncSeqRef = useRef<number>(0);

  const syncLiveNews = async (
    forceRefresh: boolean = false,
    showFeedback: boolean = false,
    langOverride?: 'en' | 'ta' | 'si'
  ) => {
    const activeLang = langOverride || profileRef.current?.language || 'en';
    const seq = ++newsSyncSeqRef.current;
    setIsNewsRefreshing(true);
    try {
      const result = await newsService.fetchLiveNews(forceRefresh, activeLang);
      if (seq !== newsSyncSeqRef.current) return;
      const prevById = new Map<string, CryptoNewsItem>(newsRef.current.map((item) => [item.id, item]));
      const mergedItems = result.items.map((item) => {
        const prev = prevById.get(item.id);
        if (!prev || prev.title !== item.title || prev.summary !== item.summary) return item;
        return {
          ...item,
          titleTa: item.titleTa || prev.titleTa,
          summaryTa: item.summaryTa || prev.summaryTa,
          titleSi: item.titleSi || prev.titleSi,
          summarySi: item.summarySi || prev.summarySi,
        };
      });
      const newArrivalsCount = mergedItems.filter((item) => !prevById.has(item.id)).length;
      setNews(mergedItems);
      if (result.feedsActive.length > 0) {
        setLiveNewsFeedsActive(result.feedsActive);
      }
      if (prevById.size > 0 && newArrivalsCount > 0) {
        setUnreadNotificationsCount((prev) => prev + newArrivalsCount);
      }
      if (showFeedback) {
        const sourcesText =
          result.feedsActive.length > 0 ? result.feedsActive.join(', ') : 'Live RSS Wire';
        showToast(
          activeLang === 'ta'
            ? `⚡ ${mergedItems.length} நேரடிச் செய்திகள் தமிழில் புதுப்பிக்கப்பட்டன (${sourcesText})`
            : `⚡ Synced ${mergedItems.length} live headlines (${sourcesText})`
        );
      }
    } catch (err: any) {
      if (seq === newsSyncSeqRef.current && showFeedback) {
        showToast(err?.message || 'Unable to sync live crypto news feeds right now.');
      }
    } finally {
      if (seq === newsSyncSeqRef.current) {
        setIsNewsRefreshing(false);
      }
    }
  };

  // Fetch real live crypto news immediately on mount/language change and poll every 60 seconds
  const currentAppLanguage = profile.language || 'en';
  useEffect(() => {
    void syncLiveNews(false, false, currentAppLanguage);
    const newsTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void syncLiveNews(false, false, profileRef.current?.language || 'en');
    }, 60000);
    return () => clearInterval(newsTimer);
  }, [currentAppLanguage]);

  const handleSelectNewsItem = (item: CryptoNewsItem) => {
    setSelectedNewsItem(item);
  };

  const handleRefreshNews = () => {
    void syncLiveNews(true, true, profile.language || 'en');
  };

  const handleDeployBotFromNews = (symbol: string, strategy?: StrategyType) => {
    setModalSymbol(symbol);
    setIsCreateBotOpen(true);
  };

  const handleQuickTradeFromNews = (symbol: string) => {
    setModalSymbol(symbol);
    setIsQuickTradeOpen(true);
  };

  // Notification Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Sync profile theme to document html element
  useEffect(() => {
    const root = document.documentElement;
    if (profile.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [profile.theme]);

  // Live Market API Sync State
  const [lastSyncedTime, setLastSyncedTime] = useState<string>(() => new Date().toLocaleTimeString());
  const [isLiveSyncing, setIsLiveSyncing] = useState<boolean>(false);

  // Handle Adding a new Binance Pair
  const handleAddPair = (newTicker: CryptoTicker) => {
    const updated = storage.addTicker(newTicker);
    setTickers(updated);
    showToast(`🟢 Added ${newTicker.symbol} (${newTicker.name}) to Binance live market!`);
  };

  // Handle Removing a Pair
  const handleRemovePair = (symbol: string) => {
    const updated = storage.removeTicker(symbol);
    setTickers(updated);
    showToast(`Removed ${symbol} from active markets.`);
  };

  // Active Auto-Trading & Dynamic Cancellation Engine
  // Evaluates running bots strictly in their own assigned mode (PAPER / DEMO / LIVE)
  const runBotExecutionCycle = (activeTickers?: CryptoTicker[]) => {
    saveLastBackgroundTickTime(Date.now());
    const currentProfile = profileRef.current;
    const tickersToUse = activeTickers && activeTickers.length > 0 ? activeTickers : tickersRef.current;

    if (!approvedRef.current || !autoTradeRef.current || currentProfile.panicKillSwitchActive) {
      return;
    }

    const activeTimeZone = currentProfile.timezone || getActiveTimeZone();
    const currentBots = botsRef.current;
    const preReconcile = reconcileDailyLossCircuitBreaker({
      bots: currentBots,
      protection: currentProfile.dailyLossProtection,
      orders: ordersRef.current,
      fallbackMode: modeRef.current,
      timeZone: activeTimeZone,
      profile: currentProfile,
    });
    const normalizedProtection = preReconcile.protection;
    const protectionDayChanged =
      preReconcile.protectionChanged ||
      normalizedProtection.lastLossDate !== currentProfile.dailyLossProtection?.lastLossDate;
    const workingBots = preReconcile.bots;

    if (preReconcile.botsChanged) {
      botsRef.current = workingBots;
      setBots(workingBots);
      storage.saveBots(workingBots);
    }
    if (preReconcile.protectionChanged) {
      handleSaveProfile({
        ...currentProfile,
        dailyLossProtection: normalizedProtection,
      });
    }
    if ((preReconcile.resumedCount || 0) > 0) {
      showToast(`☀️ New trading day: Auto-resumed ${preReconcile.resumedCount} previous-day loss-paused bot(s).`);
    }
    if (preReconcile.trippedNow || preReconcile.pausedCount > 0) {
      const cbMsg =
        preReconcile.tripReason ||
        normalizedProtection.trippedReason ||
        `Daily loss limit reached (${normalizedProtection.currentDayLosses}/${normalizedProtection.maxLossesPerDay} losses)`;
      showToast(`🛑 CIRCUIT BREAKER: ${cbMsg} · Paused ${preReconcile.pausedCount} running bot(s).`);
      dispatchRealtimeTelegramAlert(
        'BOT_STOPPED',
        `Circuit Breaker (${preReconcile.pausedModes.join('/') || modeRef.current})`,
        formatBotStoppedTelegramMessage({
          trigger: 'CIRCUIT_BREAKER',
          mode: preReconcile.pausedModes[0] || modeRef.current,
          pausedCount: preReconcile.pausedCount,
          reason: cbMsg,
          language: currentProfile.language || 'en',
        }),
        `cb_pre:${normalizedProtection.lastLossDate}:${normalizedProtection.currentDayLosses}:${preReconcile.pausedCount}`
      );
    }

    const runningModes = new Set<Mode>();
    for (const b of workingBots) {
      if (b.status === 'RUNNING' || isPanicPausedBot(b)) {
        runningModes.add((b.mode || 'PAPER') as Mode);
      }
    }

    const hasRunningTestBots = testWalletRef.current.bots.some((b) => b.status === 'RUNNING');

    if (runningModes.size === 0 && !protectionDayChanged && !hasRunningTestBots) {
      return;
    }

    const hasConnectedLiveExchange = runningModes.has('LIVE')
      ? exchangeKeysRef.current.some((k) => hasRealExchangeCredentials(k) && !k.isTestnet)
      : false;
    const hasConnectedDemoExchange = runningModes.has('DEMO')
      ? exchangeKeysRef.current.some((k) => hasRealExchangeCredentials(k) && k.isTestnet)
      : false;

    const walletsByMode: Partial<Record<Mode, WalletAccount>> = {};
    const holdingsByMode: Partial<Record<Mode, Record<string, any>>> = {};
    for (const activeM of runningModes) {
      const w = ensureModeWallet(currentProfile, activeM, workingBots, ordersRef.current);
      walletsByMode[activeM] = w;
      holdingsByMode[activeM] = w.holdings;
    }
    const allOpenPositions = workingBots
      .map((b) => b.openPosition)
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.quantity > 0));

    const isModeBlocked = (targetMode: Mode, protection: DailyLossProtection): boolean => {
      const modeMatches = !protection.trippedMode || protection.trippedMode === targetMode;
      if (protection.isCircuitBreakerTripped && modeMatches) return true;
      if (protection.enabled) {
        const maxLimit = Math.max(1, protection.maxLossesPerDay || 3);
        if ((protection.currentDayLosses || 0) >= maxLimit) return true;
      }
      const maxConsec = Math.max(1, protection.consecutiveLossLimit || 3);
      if (protection.autoPauseBots !== false && (protection.consecutiveLosses || 0) >= maxConsec) {
        return true;
      }
      return false;
    };

    const maxDailyLimit = Math.max(1, normalizedProtection.maxLossesPerDay || 3);
    const maxConsecLimit = Math.max(1, normalizedProtection.consecutiveLossLimit || 3);
    let projectedDayLosses = normalizedProtection.currentDayLosses || 0;
    let projectedConsecLosses = normalizedProtection.consecutiveLosses || 0;
    let trippedAllThisCycle = false;
    const trippedModesThisCycle = new Set<Mode>();

    let hasChanges = false;
    let walletUpdated = false;
    let futuresMarginUpdated = false;
    let workingFuturesMargin = currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
    const protectionEvents: Array<{ type: 'WIN' | 'LOSS'; mode: Mode }> = [];
    const lossesByMode: Record<Mode, number> = { PAPER: 0, DEMO: 0, LIVE: 0 };
    const historyOrdersToAdd: Order[] = [];
    let latestNotification: string | null = null;
    const pendingRealDispatches: Array<{
      bot: BotModel;
      botMode: Mode;
      marketType: 'SPOT' | 'FUTURES';
      exchangeKey: ExchangeKeyConfig;
      updatedBot: BotModel;
      executedOrders: Order[];
      canceledOrders: Order[];
      updatedWallet?: WalletAccount;
      preWalletUpdatedAt?: string;
      updatedFuturesMargin?: number;
      pnlChange: number;
      occurredLoss: boolean;
    }> = [];

    const emotionalFilterConfig = normalizeEmotionalFilterConfig(currentProfile.emotionalFilter);
    const panicAssessment = assessMarketPanicState({
      tickers: tickersToUse,
      news: newsRef.current,
      currentDayLosses: normalizedProtection.currentDayLosses,
      maxLossesPerDay: maxDailyLimit,
      config: emotionalFilterConfig,
      language: currentProfile.language || 'en',
    });

    if (
      panicAssessment.isProtectionActive &&
      emotionalFilterConfig.telegramPanicAlertEnabled &&
      Date.now() - lastPanicTelegramAtRef.current > 15 * 60_000
    ) {
      lastPanicTelegramAtRef.current = Date.now();
      dispatchRealtimeTelegramAlert(
        'BOT_STOPPED',
        `AI Panic Guard · ${panicAssessment.level} (${panicAssessment.panicScore}/100)`,
        formatBotStoppedTelegramMessage({
          trigger: 'PANIC_GUARD',
          mode: modeRef.current,
          reason: `${panicAssessment.headline} · ${panicAssessment.actionSummary}`,
          language: currentProfile.language || 'en',
        }),
        `panic_guard:${panicAssessment.level}:${Math.floor(Date.now() / (15 * 60_000))}`
      );
    }

    const updatedBots = workingBots.map((rawBot) => {
      if (!rawBot) return rawBot;
      const botMode: Mode = rawBot.mode || 'PAPER';
      const modeBlocked =
        trippedAllThisCycle ||
        trippedModesThisCycle.has(botMode) ||
        isModeBlocked(botMode, normalizedProtection);

      let bot = rawBot;
      if (shouldAutoResumePanicPausedBot(rawBot, panicAssessment, modeBlocked)) {
        hasChanges = true;
        const resumeTs = new Date().toISOString();
        bot = {
          ...rawBot,
          status: 'RUNNING' as BotStatus,
          pausedBy: undefined,
          pausedMode: undefined,
          pauseReason: undefined,
          lastActivityAt: resumeTs,
          logs: [
            {
              id: `l_panclr_${Date.now()}_${rawBot.id}`,
              timestamp: resumeTs,
              level: 'INFO' as const,
              message: '☀️ [PANIC CLEARED] Market returned to CALM — bot auto-resumed for trading.',
            },
            ...(rawBot.logs || []),
          ].slice(0, 50),
        };
      }

      if (bot.status !== 'RUNNING') return bot;
      const isRealExchange = botMode === 'DEMO' || botMode === 'LIVE';

      if (isRealExchange && pendingExchangeBotIdsRef.current.has(bot.id)) {
        return bot;
      }

      if (modeBlocked) {
        return bot;
      }
      const matchingTicker = tickersToUse.find((t) => t.symbol === bot.pair);
      if (!matchingTicker) return bot;

      const cachedChartEntry =
        bot.strategy === 'FUTURES_GRID'
          ? (chartAnalysisCacheRef.current.get(`${bot.pair}:FUTURES`) ??
            chartAnalysisCacheRef.current.get(bot.pair))
          : chartAnalysisCacheRef.current.get(bot.pair);
      const freshChartAnalysis =
        cachedChartEntry && Date.now() - cachedChartEntry.fetchedAt < 120_000
          ? cachedChartEntry.analysis
          : null;

      if (panicAssessment.shouldPauseFutures && bot.strategy === 'FUTURES_GRID' && !bot.futuresPosition) {
        hasChanges = true;
        const panicTs = new Date().toISOString();
        dispatchRealtimeTelegramAlert(
          'BOT_STOPPED',
          `${bot.name} (${bot.pair})`,
          formatBotStoppedTelegramMessage({
            trigger: 'PANIC_GUARD',
            mode: botMode,
            botName: bot.name,
            pair: bot.pair,
            reason: panicAssessment.headline,
            language: currentProfile.language || 'en',
          }),
          `panic_pause_fut:${bot.id}:${Math.floor(Date.now() / (15 * 60_000))}`
        );
        return {
          ...bot,
          status: 'PAUSED' as BotStatus,
          pausedBy: 'CIRCUIT_BREAKER' as const,
          pausedMode: botMode,
          pauseReason: panicAssessment.headline,
          lastActivityAt: panicTs,
          logs: [
            {
              id: `l_emo_fut_${Date.now()}_${bot.id}`,
              timestamp: panicTs,
              level: 'WARN' as const,
              message: `🧠 [EMOTIONAL PANIC GUARD] Auto-paused Futures bot during ${panicAssessment.level} (${panicAssessment.panicScore}/100).`,
            },
            ...(bot.logs || []),
          ].slice(0, 50),
        };
      }

      const { tickBot: guardedBot, originalStopLoss } = buildPanicGuardedBotForTick(
        bot,
        panicAssessment
      );

      // Futures route: Isolated PAPER simulation OR signed DEMO (Testnet) / LIVE (Mainnet) Exchange Orders
      if (guardedBot.strategy === 'FUTURES_GRID') {
        const futKey = isRealExchange
          ? findExchangeKeyForExecution(exchangeKeysRef.current, botMode, 'FUTURES')
          : null;
        if (isRealExchange && !futKey) {
          const warnMsg = `🔒 [${botMode} FUTURES] Connect a ${botMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Futures API Key & Secret in Settings to execute orders.`;
          if (bot.logs?.[0]?.message !== warnMsg) {
            hasChanges = true;
            const noKeyTs = new Date().toISOString();
            return {
              ...bot,
              lastActivityAt: noKeyTs,
              logs: [
                {
                  id: `l_nokey_fut_${Date.now()}_${bot.id}`,
                  timestamp: noKeyTs,
                  level: 'WARN' as const,
                  message: warnMsg,
                },
                ...(bot.logs || []),
              ].slice(0, 50),
            };
          }
          return bot;
        }

        const futEligibility = checkFuturesPaperEligibility(guardedBot, {
          allowRealExchangeMode: isRealExchange,
        });
        if (!futEligibility.allowed) return bot;

        const futAvailMargin = isRealExchange
          ? (walletsByMode[botMode]?.availableUsdt ?? getBalanceForMode(currentProfile, botMode))
          : workingFuturesMargin;

        const cleanFutSym = guardedBot.pair.replace(/[^A-Z0-9]/gi, '').toUpperCase();
        const liveFutFundingPct =
          futuresFundingRatesRef.current.get(cleanFutSym) ??
          futuresFundingRatesRef.current.get(guardedBot.pair.toUpperCase());

        const futRes = evaluateFuturesPaperBotTick(guardedBot, matchingTicker, {
          availableFuturesMargin: futAvailMargin,
          chartAnalysis: freshChartAnalysis,
          fundingRatePct: liveFutFundingPct,
          blockNewEntries: panicAssessment.shouldBlockNewEntries,
          panicBlockReason: panicAssessment.headline,
          allowRealExchangeMode: isRealExchange,
          existingOrders: [...ordersRef.current, ...historyOrdersToAdd],
          executionVenueTag: futKey
            ? `${futKey.exchangeId.toUpperCase()}_FUTURES_${futKey.isTestnet ? 'TESTNET' : 'MAINNET'}`
            : undefined,
        });

        const normalizedFutBot: BotModel = {
          ...futRes.updatedBot,
          config: {
            ...futRes.updatedBot.config,
            stopLossPercent: originalStopLoss,
          },
        };

        // In DEMO / LIVE mode, defer balance/position/order commit until /api/exchange/order succeeds
        if (isRealExchange && futRes.executedOrders.length > 0 && futKey) {
          pendingExchangeBotIdsRef.current.add(bot.id);
          pendingRealDispatches.push({
            bot,
            botMode,
            marketType: 'FUTURES',
            exchangeKey: futKey,
            updatedBot: normalizedFutBot,
            executedOrders: futRes.executedOrders,
            canceledOrders: [],
            updatedFuturesMargin: futRes.updatedFuturesMargin,
            pnlChange: futRes.pnlChange,
            occurredLoss: futRes.occurredLoss,
          });
          return bot;
        }

        if (!isRealExchange && futRes.updatedFuturesMargin !== workingFuturesMargin) {
          workingFuturesMargin = futRes.updatedFuturesMargin;
          futuresMarginUpdated = true;
        }

        if (
          futRes.executedOrders.length > 0 ||
          futRes.pnlChange !== 0 ||
          futRes.updatedBot.status !== bot.status ||
          futRes.updatedBot.futuresPosition?.id !== bot.futuresPosition?.id ||
          futRes.updatedBot.futuresPosition?.quantity !== bot.futuresPosition?.quantity ||
          futRes.updatedBot.futuresPosition?.stopLossPrice !== bot.futuresPosition?.stopLossPrice ||
          futRes.updatedBot.futuresPosition?.tp1Hit !== bot.futuresPosition?.tp1Hit ||
          futRes.updatedBot.futuresPosition?.tp2Hit !== bot.futuresPosition?.tp2Hit ||
          futRes.updatedBot.futuresPosition?.bestPrice !== bot.futuresPosition?.bestPrice ||
          futRes.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
          futRes.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
          futRes.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
          futRes.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
        ) {
          hasChanges = true;
          if (futRes.occurredLoss) {
            lossesByMode[botMode] += 1;
            projectedDayLosses += 1;
            projectedConsecLosses += 1;
            protectionEvents.push({ type: 'LOSS', mode: botMode });
            if (
              (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
              (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
            ) {
              trippedAllThisCycle = true;
              trippedModesThisCycle.add(botMode);
            }
          } else if (futRes.pnlChange > 0) {
            projectedConsecLosses = 0;
            protectionEvents.push({ type: 'WIN', mode: botMode });
          }
          if (futRes.executedOrders.length > 0) {
            historyOrdersToAdd.push(...futRes.executedOrders);
            const first = futRes.executedOrders[0];
            const isOpenOrder = first.outcome === 'OPEN' || first.outcome === 'ENTRY';
            if (isOpenOrder) {
              const dirLabel = first.side === 'BUY' ? 'LONG' : 'SHORT';
              latestNotification = `🟢 [${botMode} FUTURES] "${bot.name}" OPENED ${dirLabel} ${first.symbol} @ $${first.price.toLocaleString()}`;
            } else {
              const pnlVal = typeof first.pnl === 'number' ? first.pnl : 0;
              const pnlTxt = `${pnlVal >= 0 ? '+' : '-'}$${Math.abs(pnlVal).toFixed(2)}`;
              const verb = futRes.updatedBot.futuresPosition ? 'BOOKED TP' : 'CLOSED';
              latestNotification = `${pnlVal >= 0 ? '✅' : '🛑'} [${botMode} FUTURES] "${bot.name}" ${verb} ${first.symbol} (${pnlTxt} USDT)`;
            }
            for (const execOrd of futRes.executedOrders) {
              const isRisk =
                execOrd.type === 'STOP_LOSS' ||
                (execOrd.reason || '').toUpperCase().includes('LIQUIDATION');
              dispatchRealtimeTelegramAlert(
                isRisk ? 'STOP_LOSS' : 'TRADE',
                `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
                formatTradeTelegramMessage({
                  order: execOrd,
                  bot: normalizedFutBot,
                  mode: botMode,
                  language: currentProfile.language || 'en',
                }),
                `order:${execOrd.id}`
              );
            }
          }
          if (bot.status === 'RUNNING' && futRes.updatedBot.status === 'PAUSED') {
            const isTradeCompletePause = futRes.updatedBot.pausedBy === 'TRADE_COMPLETE';
            if (isTradeCompletePause) {
              latestNotification = `⏸️ [${botMode} FUTURES] "${bot.name}" ${futRes.updatedBot.pauseReason || 'auto-paused after trade close'}`;
              if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
                try {
                  new window.Notification(`AUVYQ · ${bot.name} Auto-Paused`, {
                    body: futRes.updatedBot.pauseReason || 'Trade closed — bot automatically paused.',
                  });
                } catch {
                  // Ignore Notification API restrictions
                }
              }
            }
            dispatchRealtimeTelegramAlert(
              'BOT_STOPPED',
              `${bot.name} (${bot.pair})`,
              formatBotStoppedTelegramMessage({
                trigger: isTradeCompletePause
                  ? 'TRADE_COMPLETE'
                  : futRes.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                  ? 'BOT_LOSS_LIMIT'
                  : 'LIQUIDATION',
                mode: botMode,
                botName: bot.name,
                pair: bot.pair,
                reason: futRes.updatedBot.pauseReason || 'Auto-paused by Futures risk protection',
                language: currentProfile.language || 'en',
              }),
              `bot_stop:${bot.id}:${futRes.updatedBot.pauseReason || 'paused'}`
            );
          }
          return normalizedFutBot;
        }
        return bot;
      }

      // Spot bot route: PAPER simulation OR signed DEMO (Testnet) / LIVE (Mainnet) Exchange Orders
      const spotKey = isRealExchange
        ? findExchangeKeyForExecution(exchangeKeysRef.current, botMode, 'SPOT')
        : null;
      if (isRealExchange && !spotKey) {
        const warnMsg = `🔒 [${botMode} SPOT] Connect a ${botMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Spot API Key & Secret in Settings to execute orders.`;
        if (bot.logs?.[0]?.message !== warnMsg) {
          hasChanges = true;
          const noKeySpotTs = new Date().toISOString();
          return {
            ...bot,
            lastActivityAt: noKeySpotTs,
            logs: [
              {
                id: `l_nokey_spot_${Date.now()}_${bot.id}`,
                timestamp: noKeySpotTs,
                level: 'WARN' as const,
                message: warnMsg,
              },
              ...(bot.logs || []),
            ].slice(0, 50),
          };
        }
        return bot;
      }

      const spotScope = checkSpotOnlyExecutionEligibility(guardedBot);
      if (!spotScope.allowed) return bot;

      const prevWallet =
        walletsByMode[botMode] ??
        ensureModeWallet(currentProfile, botMode, workingBots, ordersRef.current);
      const liveOrderBook = orderBooksBySymbolRef.current.get(guardedBot.pair) ?? null;
      const liveBookTicker = bookTickersBySymbolRef.current.get(guardedBot.pair) ?? null;
      const evalResult = evaluateBotMarketTick(
        guardedBot,
        matchingTicker,
        true,
        botMode,
        {
          holdings: holdingsByMode[botMode] ?? prevWallet.holdings,
          wallet: prevWallet,
          openPositions: allOpenPositions,
          existingOrders: [...ordersRef.current, ...historyOrdersToAdd],
          chartAnalysis: freshChartAnalysis,
          orderBook: liveOrderBook,
          bookTicker: liveBookTicker,
          requireOrderBook: true,
          blockNewEntries: panicAssessment.shouldBlockNewEntries,
          panicBlockReason: panicAssessment.headline,
          timeZone: activeTimeZone,
        }
      );

      const normalizedSpotBot: BotModel = {
        ...evalResult.updatedBot,
        config: {
          ...evalResult.updatedBot.config,
          stopLossPercent: originalStopLoss,
        },
      };

      // In DEMO / LIVE mode, defer order/wallet commit & Telegram until /api/exchange/order confirms fill
      if (isRealExchange && evalResult.executedOrders.length > 0 && spotKey) {
        pendingExchangeBotIdsRef.current.add(bot.id);
        pendingRealDispatches.push({
          bot,
          botMode,
          marketType: 'SPOT',
          exchangeKey: spotKey,
          updatedBot: normalizedSpotBot,
          executedOrders: evalResult.executedOrders,
          canceledOrders: evalResult.canceledOrders,
          updatedWallet: evalResult.updatedWallet,
          preWalletUpdatedAt: prevWallet.updatedAt,
          pnlChange: evalResult.pnlChange,
          occurredLoss: evalResult.occurredLoss,
        });
        return bot;
      }

      if (evalResult.updatedWallet && evalResult.updatedWallet !== prevWallet) {
        walletsByMode[botMode] = evalResult.updatedWallet;
        holdingsByMode[botMode] = evalResult.updatedWallet.holdings;
        walletUpdated = true;
      } else if (evalResult.executedOrders.length > 0 || evalResult.canceledOrders.length > 0) {
        holdingsByMode[botMode] = evalResult.updatedHoldings;
        walletsByMode[botMode] = {
          ...prevWallet,
          holdings: evalResult.updatedHoldings,
        };
        walletUpdated = true;
      }

      if (
        evalResult.executedOrders.length > 0 ||
        evalResult.canceledOrders.length > 0 ||
        evalResult.pnlChange !== 0 ||
        evalResult.updatedBot.status !== bot.status ||
        evalResult.updatedBot.openPosition?.id !== bot.openPosition?.id ||
        evalResult.updatedBot.activeOrdersCount !== bot.activeOrdersCount ||
        evalResult.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
        evalResult.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
        evalResult.updatedBot.bearishConfirmationCount !== bot.bearishConfirmationCount ||
        evalResult.updatedBot.config.upperPrice !== bot.config.upperPrice ||
        evalResult.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
        evalResult.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
      ) {
        hasChanges = true;
        if (evalResult.occurredLoss) {
          lossesByMode[botMode] += 1;
          projectedDayLosses += 1;
          projectedConsecLosses += 1;
          protectionEvents.push({ type: 'LOSS', mode: botMode });
          if (
            (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
            (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
          ) {
            trippedAllThisCycle = true;
            trippedModesThisCycle.add(botMode);
          }
        } else if (evalResult.pnlChange > 0) {
          projectedConsecLosses = 0;
          protectionEvents.push({ type: 'WIN', mode: botMode });
        }
        if (evalResult.executedOrders.length > 0) {
          historyOrdersToAdd.push(...evalResult.executedOrders);
          const first = evalResult.executedOrders[0];
          const isBuyEntry = first.side === 'BUY' && typeof first.pnl !== 'number';
          if (isBuyEntry) {
            latestNotification = `🔵 [${botMode} SPOT] "${bot.name}" BOUGHT ${first.symbol} @ $${first.price.toLocaleString()}`;
          } else {
            const pnlVal = typeof first.pnl === 'number' ? first.pnl : 0;
            const pnlTxt = `${pnlVal >= 0 ? '+' : '-'}$${Math.abs(pnlVal).toFixed(2)}`;
            latestNotification = `${pnlVal >= 0 ? '✅' : '⚠️'} [${botMode} SPOT] "${bot.name}" SOLD ${first.symbol} (${pnlTxt} USDT)`;
          }
          for (const execOrd of evalResult.executedOrders) {
            const isRisk =
              execOrd.type === 'STOP_LOSS' ||
              (execOrd.reason || '').toUpperCase().includes('RISK PROTECTION');
            dispatchRealtimeTelegramAlert(
              isRisk ? 'STOP_LOSS' : 'TRADE',
              `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
              formatTradeTelegramMessage({
                order: execOrd,
                bot: normalizedSpotBot,
                mode: botMode,
                language: currentProfile.language || 'en',
              }),
              `order:${execOrd.id}`
            );
          }
        }
        if (bot.status === 'RUNNING' && evalResult.updatedBot.status === 'PAUSED') {
          const isTradeCompletePause = evalResult.updatedBot.pausedBy === 'TRADE_COMPLETE';
          if (isTradeCompletePause) {
            latestNotification = `⏸️ [${botMode} SPOT] "${bot.name}" ${evalResult.updatedBot.pauseReason || 'auto-paused after trade close'}`;
            if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
              try {
                new window.Notification(`AUVYQ · ${bot.name} Auto-Paused`, {
                  body: evalResult.updatedBot.pauseReason || 'Trade closed — bot automatically paused.',
                });
              } catch {
                // Ignore Notification API restrictions
              }
            }
          }
          dispatchRealtimeTelegramAlert(
            'BOT_STOPPED',
            `${bot.name} (${bot.pair})`,
            formatBotStoppedTelegramMessage({
              trigger: isTradeCompletePause
                ? 'TRADE_COMPLETE'
                : evalResult.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                ? 'BOT_LOSS_LIMIT'
                : 'CIRCUIT_BREAKER',
              mode: botMode,
              botName: bot.name,
              pair: bot.pair,
              reason: evalResult.updatedBot.pauseReason || 'Auto-paused by Spot risk rule',
              language: currentProfile.language || 'en',
            }),
            `bot_stop:${bot.id}:${evalResult.updatedBot.pauseReason || 'paused'}`
          );
        }
        if (evalResult.canceledOrders.length > 0) {
          historyOrdersToAdd.push(...evalResult.canceledOrders);
          const first = evalResult.canceledOrders[0];
          if (!latestNotification) {
            latestNotification = `⚪ [${botMode} ORDER CANCELED] "${bot.name}" canceled out-of-range ${first.side} order at $${first.price.toLocaleString()}`;
          }
        }
        return normalizedSpotBot;
      }
      return bot;
    });

    if (hasChanges) {
      let nextOrdersList = ordersRef.current;
      if (historyOrdersToAdd.length > 0) {
        const seen = new Set<string>();
        nextOrdersList = [...historyOrdersToAdd, ...ordersRef.current].filter((o) => {
          if (!o?.id || seen.has(o.id)) return false;
          seen.add(o.id);
          return true;
        });
        ordersRef.current = nextOrdersList;
        setOrders(nextOrdersList);
        storage.saveOrders(nextOrdersList);
      }

      let nextProtection = normalizedProtection;
      for (const evt of protectionEvents) {
        if (evt.type === 'WIN') {
          nextProtection = recordWinOnProtection(nextProtection, new Date(), activeTimeZone);
        } else {
          const lossRes = recordLossOnProtection(nextProtection, 1, new Date(), activeTimeZone);
          nextProtection = lossRes.protection;
        }
      }

      const fallbackTripMode: Mode = trippedModesThisCycle.values().next().value || modeRef.current;
      const postCycleProfile: UserProfile = {
        ...currentProfile,
        paperBalance: walletsByMode.PAPER ? roundDec(walletsByMode.PAPER.availableUsdt, 2) : currentProfile.paperBalance,
        futuresPaperBalance: futuresMarginUpdated
          ? roundDec(workingFuturesMargin, 2)
          : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE),
        demoBalance: walletsByMode.DEMO ? roundDec(walletsByMode.DEMO.availableUsdt, 2) : currentProfile.demoBalance,
        liveBalance: walletsByMode.LIVE ? roundDec(walletsByMode.LIVE.availableUsdt, 2) : currentProfile.liveBalance,
        wallets: {
          ...(currentProfile.wallets || {}),
          ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {}),
          ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {}),
          ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}),
        },
      };
      const postReconcile = reconcileDailyLossCircuitBreaker({
        bots: updatedBots,
        protection: nextProtection,
        orders: nextOrdersList,
        fallbackMode: fallbackTripMode,
        timeZone: activeTimeZone,
        profile: postCycleProfile,
      });
      const finalCycleBots = postReconcile.bots;
      nextProtection = postReconcile.protection;

      botsRef.current = finalCycleBots;
      setBots(finalCycleBots);
      storage.saveBots(finalCycleBots);

      const hasProtectionUpdate =
        postReconcile.protectionChanged || nextProtection !== normalizedProtection;

      if (walletUpdated || futuresMarginUpdated || protectionDayChanged || hasProtectionUpdate) {
        const nextPaper = walletsByMode.PAPER ? roundDec(walletsByMode.PAPER.availableUsdt, 2) : currentProfile.paperBalance;
        const nextDemo = walletsByMode.DEMO ? roundDec(walletsByMode.DEMO.availableUsdt, 2) : currentProfile.demoBalance;
        const nextLive = walletsByMode.LIVE ? roundDec(walletsByMode.LIVE.availableUsdt, 2) : currentProfile.liveBalance;
        const nextProfile: UserProfile = {
          ...currentProfile,
          paperBalance: nextPaper,
          futuresPaperBalance: futuresMarginUpdated
            ? roundDec(workingFuturesMargin, 2)
            : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE),
          demoBalance: nextDemo,
          liveBalance: nextLive,
          dailyLossProtection: nextProtection,
          wallets: {
            ...(currentProfile.wallets || {}),
            ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {}),
            ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {}),
            ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}),
          },
          spotHoldings: {
            ...(currentProfile.spotHoldings || {}),
            ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER.holdings } : {}),
            ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO.holdings } : {}),
            ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE.holdings } : {}),
          },
        };
        handleSaveProfile(nextProfile);
      }

      if (postReconcile.trippedNow || postReconcile.pausedCount > 0) {
        const cbReason =
          postReconcile.tripReason ||
          nextProtection.trippedReason ||
          `Daily limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} losses)`;
        const affectedModesLabel =
          postReconcile.pausedModes.length > 0 ? postReconcile.pausedModes.join('/') : fallbackTripMode;
        showToast(
          `🛑 CIRCUIT BREAKER (${affectedModesLabel}): ${cbReason} · Paused ${postReconcile.pausedCount} running bot(s).`
        );
        dispatchRealtimeTelegramAlert(
          'BOT_STOPPED',
          `Circuit Breaker (${affectedModesLabel})`,
          formatBotStoppedTelegramMessage({
            trigger: 'CIRCUIT_BREAKER',
            mode: postReconcile.pausedModes[0] || fallbackTripMode,
            pausedCount: postReconcile.pausedCount,
            reason: cbReason,
            language: currentProfile.language || 'en',
          })
        );
      } else {
        if (latestNotification) {
          showToast(latestNotification);
        }
        if (lossesByMode.PAPER > 0 || lossesByMode.DEMO > 0 || lossesByMode.LIVE > 0) {
          showToast(
            `⚠️ Loss registered (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} today · Consecutive ${nextProtection.consecutiveLosses}/${nextProtection.consecutiveLossLimit}).`
          );
        }
      }
    } else if (protectionDayChanged) {
      handleSaveProfile({
        ...currentProfile,
        dailyLossProtection: normalizedProtection,
      });
    }

    // Isolated $100 TEST WALLET tick evaluation (only runs explicitly started Test Bots; never touches main wallet)
    if (testWalletRef.current.bots.some((b) => b.status === 'RUNNING')) {
      const freshChartMap = new Map<string, RealMarketAnalysisResult>();
      const nowChartTs = Date.now();
      chartAnalysisCacheRef.current.forEach((v, k) => {
        if (!k.endsWith(':FUTURES') && nowChartTs - v.fetchedAt < 120_000) {
          freshChartMap.set(k, v.analysis);
        }
      });
      const testRes = evaluateTestWalletTick(testWalletRef.current, tickersToUse, {
        orderBooksBySymbol: orderBooksBySymbolRef.current,
        bookTickersBySymbol: bookTickersBySymbolRef.current,
        chartAnalysisBySymbol: freshChartMap,
        requireOrderBook: true,
      });
      if (testRes.nextState !== testWalletRef.current) {
        testWalletRef.current = testRes.nextState;
        setTestWalletState(testRes.nextState);
        storage.saveTestWalletState(testRes.nextState);
        if (testRes.trippedReason) {
          showToast(`🛑 [TEST WALLET] Safety pause triggered: ${testRes.trippedReason}`);
          dispatchRealtimeTelegramAlert(
            'BOT_STOPPED',
            'TEST WALLET Safety Pause',
            formatBotStoppedTelegramMessage({
              trigger: 'BOT_LOSS_LIMIT',
              mode: 'PAPER',
              botName: '$100 TEST WALLET',
              reason: testRes.trippedReason,
              language: currentProfile.language || 'en',
            }),
            `testwallet_stop:${testRes.trippedReason}`
          );
        } else if (testRes.executedOrders.length > 0) {
          const first = testRes.executedOrders[0];
          showToast(`🧪 [TEST WALLET] ${first.side} ${first.symbol} @ $${first.price.toLocaleString()}`);
          for (const execOrd of testRes.executedOrders) {
            const matchedTestBot = testRes.nextState.bots.find((tb) => tb.id === execOrd.botId);
            const isRisk =
              execOrd.type === 'STOP_LOSS' ||
              (execOrd.reason || '').toUpperCase().includes('RISK PROTECTION');
            dispatchRealtimeTelegramAlert(
              isRisk ? 'STOP_LOSS' : 'TRADE',
              `TEST · ${execOrd.symbol} ${execOrd.side}`,
              formatTradeTelegramMessage({
                order: execOrd,
                bot: matchedTestBot,
                mode: 'PAPER',
                language: currentProfile.language || 'en',
              }),
              `order:${execOrd.id}`
            );
          }
        }
      }
    }

    // Async dispatch for real Binance/Bybit Spot & Futures orders in DEMO / LIVE modes
    for (const item of pendingRealDispatches) {
      (async () => {
        try {
          const confirmedOrders: Order[] = [];
          for (const ord of item.executedOrders) {
            const isFuturesClose =
              item.marketType === 'FUTURES' &&
              ord.outcome !== 'OPEN' &&
              ord.outcome !== 'ENTRY';
            const posSide: 'LONG' | 'SHORT' | undefined =
              item.marketType === 'FUTURES'
                ? ((isFuturesClose
                    ? item.bot.futuresPosition?.side
                    : ord.side === 'BUY'
                    ? 'LONG'
                    : 'SHORT') || 'LONG')
                : undefined;
            const exchRes = await submitRealExchangeOrder(item.exchangeKey, {
              symbol: ord.symbol,
              side: ord.side,
              type: 'MARKET',
              marketType: item.marketType,
              quantity: ord.amount,
              price: ord.price,
              leverage: item.marketType === 'FUTURES' ? (item.bot.config.leverage || 3) : undefined,
              marginType: item.marketType === 'FUTURES' ? (item.bot.config.marginType || 'ISOLATED') : undefined,
              reduceOnly: isFuturesClose,
              positionSide: posSide,
            });
            const actualPx = exchRes.executedPrice > 0 ? exchRes.executedPrice : ord.price;
            const actualQty = exchRes.executedQty > 0 ? exchRes.executedQty : ord.amount;
            confirmedOrders.push({
              ...ord,
              mode: item.botMode,
              isDemo: item.botMode !== 'LIVE',
              price: actualPx,
              amount: actualQty,
              total: roundDec(actualPx * actualQty, 2),
              fee: exchRes.fee > 0 ? roundDec(exchRes.fee, 8) : ord.fee,
              exchangeOrderId: exchRes.exchangeOrderId,
              executionVenue: exchRes.executionVenue,
              reason: `${ord.reason || ord.side} · ${exchRes.executionVenue} #${exchRes.exchangeOrderId}`,
            });
          }

          const venueTag =
            confirmedOrders[0]?.executionVenue ||
            `${item.exchangeKey.exchangeId.toUpperCase()} ${item.marketType}`;
          const exchNowIso = new Date().toISOString();
          const exchLog = {
            id: `l_ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: exchNowIso,
            level: 'SUCCESS' as const,
            message: `🌐 [${venueTag}] Executed ${confirmedOrders[0]?.side} #${confirmedOrders[0]?.exchangeOrderId} @ $${confirmedOrders[0]?.price}`,
          };

          const firstConfirmed = confirmedOrders[0];
          const isConfirmedFuturesEntry =
            Boolean(firstConfirmed) &&
            (firstConfirmed.outcome === 'OPEN' || firstConfirmed.outcome === 'ENTRY');

          const liveBot = botsRef.current.find((b) => b.id === item.bot.id);
          const preservePauseState =
            liveBot && liveBot.status === 'PAUSED'
              ? {
                  status: liveBot.status,
                  pausedBy: liveBot.pausedBy,
                  pauseReason: liveBot.pauseReason,
                  pausedMode: liveBot.pausedMode,
                }
              : {};

          const syncedBot: BotModel = {
            ...item.updatedBot,
            ...preservePauseState,
            lastActivityAt: exchNowIso,
            openPosition:
              item.updatedBot.openPosition && firstConfirmed && item.marketType === 'SPOT'
                ? {
                    ...item.updatedBot.openPosition,
                    entryPrice: firstConfirmed.price,
                    quantity: firstConfirmed.amount,
                  }
                : item.updatedBot.openPosition,
            futuresPosition:
              item.updatedBot.futuresPosition && firstConfirmed && item.marketType === 'FUTURES' && isConfirmedFuturesEntry
                ? {
                    ...item.updatedBot.futuresPosition,
                    entryPrice: firstConfirmed.price,
                    quantity: firstConfirmed.amount,
                    initialQuantity: firstConfirmed.amount,
                  }
                : item.updatedBot.futuresPosition,
            logs: [exchLog, ...item.updatedBot.logs].slice(0, 50),
          };

          if (liveBot) {
            const latestBots = botsRef.current.map((b) => (b.id === item.bot.id ? syncedBot : b));
            botsRef.current = latestBots;
            setBots(latestBots);
            storage.saveBots(latestBots);
          }

          const mergedOrders = [...confirmedOrders, ...item.canceledOrders, ...ordersRef.current];
          const seen = new Set<string>();
          const dedupedOrders = mergedOrders.filter((o) => {
            if (!o?.id || seen.has(o.id)) return false;
            seen.add(o.id);
            return true;
          });
          ordersRef.current = dedupedOrders;
          setOrders(dedupedOrders);
          storage.saveOrders(dedupedOrders);

          const latestProfile = profileRef.current;
          if (item.marketType === 'SPOT' && item.updatedWallet) {
            const curLatestWallet = ensureModeWallet(latestProfile, item.botMode);
            let nextWallet = item.updatedWallet;
            if (
              item.preWalletUpdatedAt &&
              curLatestWallet.updatedAt !== item.preWalletUpdatedAt
            ) {
              let working = curLatestWallet;
              for (const canOrd of item.canceledOrders) {
                if (canOrd.side === 'BUY') {
                  const rel = cancelBuyOrderReservation(working, {
                    orderId: canOrd.id,
                    reason: canOrd.reason || 'Grid order canceled',
                  });
                  if (rel.ok) working = rel.wallet;
                } else {
                  const rel = cancelSellOrderReservation(working, {
                    orderId: canOrd.id,
                    botId: item.bot.id,
                    symbol: canOrd.symbol,
                    quantity: canOrd.remainingQuantity ?? canOrd.amount,
                    reason: canOrd.reason || 'Grid order canceled',
                  });
                  if (rel.ok) working = rel.wallet;
                }
              }
              for (const confOrd of confirmedOrders) {
                if (confOrd.side === 'BUY') {
                  const tx = executeSpotBuy(working, {
                    orderId: confOrd.id,
                    botId: item.bot.id,
                    symbol: confOrd.symbol,
                    price: confOrd.price,
                    quantity: confOrd.amount,
                    feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : undefined,
                  });
                  if (tx.ok) working = tx.wallet;
                } else {
                  const tx = executeSpotSell(working, {
                    orderId: confOrd.id,
                    botId: item.bot.id,
                    symbol: confOrd.symbol,
                    price: confOrd.price,
                    quantity: confOrd.amount,
                    feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : undefined,
                  });
                  if (tx.ok) working = tx.wallet;
                }
              }
              nextWallet = working;
            }
            const avail = roundDec(nextWallet.availableUsdt, 2);
            handleSaveProfile({
              ...latestProfile,
              demoBalance: item.botMode === 'DEMO' ? avail : latestProfile.demoBalance,
              liveBalance: item.botMode === 'LIVE' ? avail : latestProfile.liveBalance,
              wallets: {
                ...(latestProfile.wallets || {}),
                [item.botMode]: nextWallet,
              },
              spotHoldings: {
                ...(latestProfile.spotHoldings || {}),
                [item.botMode]: nextWallet.holdings,
              },
            });
          } else if (item.marketType === 'FUTURES' && typeof item.updatedFuturesMargin === 'number') {
            const avail = roundDec(item.updatedFuturesMargin, 2);
            const curWallet = ensureModeWallet(latestProfile, item.botMode);
            const nextWallet: WalletAccount = {
              ...curWallet,
              availableUsdt: avail,
              totalCash: roundDec(avail + (curWallet.reservedUsdt || 0), 2),
              updatedAt: new Date().toISOString(),
            };
            handleSaveProfile({
              ...latestProfile,
              demoBalance: item.botMode === 'DEMO' ? avail : latestProfile.demoBalance,
              liveBalance: item.botMode === 'LIVE' ? avail : latestProfile.liveBalance,
              wallets: {
                ...(latestProfile.wallets || {}),
                [item.botMode]: nextWallet,
              },
            });
          }

          if (item.occurredLoss) {
            recordDailyLossCount(1, item.botMode);
          } else if (item.pnlChange > 0) {
            const nextProt = recordWinOnProtection(
              profileRef.current.dailyLossProtection,
              new Date(),
              profileRef.current.timezone || getActiveTimeZone()
            );
            handleSaveProfile({
              ...profileRef.current,
              dailyLossProtection: nextProt,
            });
          }

          for (const execOrd of confirmedOrders) {
            const isRisk =
              execOrd.type === 'STOP_LOSS' ||
              (execOrd.reason || '').toUpperCase().includes('RISK PROTECTION') ||
              (execOrd.reason || '').toUpperCase().includes('LIQUIDATION');
            dispatchRealtimeTelegramAlert(
              isRisk ? 'STOP_LOSS' : 'TRADE',
              `${execOrd.symbol} ${execOrd.side} · ${item.bot.name}`,
              formatTradeTelegramMessage({
                order: execOrd,
                bot: syncedBot,
                mode: item.botMode,
                language: profileRef.current.language || 'en',
              }),
              `order:${execOrd.id}`
            );
          }

          if (firstConfirmed) {
            showToast(
              `🌐 [${firstConfirmed.executionVenue}] "${item.bot.name}" filled ${firstConfirmed.side} ${firstConfirmed.amount} ${firstConfirmed.symbol} (#${firstConfirmed.exchangeOrderId})`
            );
          }
        } catch (err: any) {
          const errMsg = err?.message || 'Exchange order rejected';
          const errNowIso = new Date().toISOString();
          const errLog = {
            id: `l_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: errNowIso,
            level: 'WARN' as const,
            message: `⚠️ [${item.botMode} ${item.marketType} REJECTED] ${errMsg}`,
          };
          const liveBot = botsRef.current.find((b) => b.id === item.bot.id);
          if (liveBot) {
            const latestBots = botsRef.current.map((b) =>
              b.id === item.bot.id ? { ...b, lastActivityAt: errNowIso, logs: [errLog, ...b.logs].slice(0, 50) } : b
            );
            botsRef.current = latestBots;
            setBots(latestBots);
            storage.saveBots(latestBots);
          }
          showToast(`🛑 [${item.bot.name}] Exchange rejected order: ${errMsg}`);
        } finally {
          pendingExchangeBotIdsRef.current.delete(item.bot.id);
        }
      })();
    }
  };

  // Sync real-time market prices from Binance API endpoint for all tracked pairs
  const fetchLiveTickers = async (showNotification: boolean = false) => {
    if (liveTickerInFlightRef.current) return;
    liveTickerInFlightRef.current = true;
    if (showNotification) {
      setIsLiveSyncing(true);
    }
    try {
      const currentTickers = tickersRef.current.length > 0 ? tickersRef.current : storage.getTickers();
      const symbolsParam = encodeURIComponent(JSON.stringify(currentTickers.map(t => t.symbol.replace('/', ''))));
      const res = await fetch(`/api/market/live-tickers?symbols=${symbolsParam}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        let anyPriceChanged = false;
        const updatedTickersList = currentTickers.map((t) => {
          const cleanSymbol = t.symbol.replace('/', '');
          const remoteItem = json.data.find((d: any) => d.symbol === cleanSymbol);
          if (remoteItem) {
            const livePrice = parseFloat(remoteItem.lastPrice);
            const change24h = parseFloat(remoteItem.priceChangePercent);
            const high24h = parseFloat(remoteItem.highPrice);
            const low24h = parseFloat(remoteItem.lowPrice);
            const volume24h = parseFloat(remoteItem.quoteVolume);
            const decimals = livePrice < 0.1 ? 6 : livePrice < 10 ? 4 : 2;
            const roundedPrice = Number(livePrice.toFixed(decimals));
            const roundedChange = Number(change24h.toFixed(2));
            const roundedHigh = Number(high24h.toFixed(decimals));
            const roundedLow = Number(low24h.toFixed(decimals));

            if (
              roundedPrice !== t.price ||
              roundedChange !== t.change24h ||
              roundedHigh !== t.high24h ||
              roundedLow !== t.low24h
            ) {
              anyPriceChanged = true;
            }

            const prevLast = t.sparkline[t.sparkline.length - 1] ?? roundedPrice;
            const isStaleSparkline =
              prevLast <= 0 ||
              Math.abs(prevLast - roundedPrice) / Math.max(roundedPrice, 0.000001) > 0.025;
            const sparkline = isStaleSparkline
              ? Array.from({ length: Math.max(t.sparkline.length, 7) }, () => roundedPrice)
              : [...t.sparkline.slice(1), roundedPrice];

            const observedAt = Date.now();
            return {
              ...t,
              price: roundedPrice,
              change24h: roundedChange,
              high24h: roundedHigh,
              low24h: roundedLow,
              volume24h,
              sparkline,
              timestamp: observedAt,
              updatedAt: new Date(observedAt).toISOString(),
              source: 'BINANCE_LIVE' as const,
              isSynthetic: false,
            };
          }
          return t;
        });

        tickersRef.current = updatedTickersList;
        if (anyPriceChanged || showNotification) {
          setTickers(updatedTickersList);
        }

        const nowMs = Date.now();
        if (showNotification || nowMs - lastTickerPersistAtRef.current >= 20000) {
          storage.saveTickers(updatedTickersList);
          lastTickerPersistAtRef.current = nowMs;
        }

        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (anyPriceChanged || showNotification) {
          setLastSyncedTime(timeStr);
        }
        if (showNotification) {
          showToast(`🟢 Live Market Prices Synced from Binance (${timeStr})`);
        }
        // Refresh genuine Binance Spot order books & bookTickers for active RUNNING Spot bots (main + Test Wallet)
        const runningSpotPairs = Array.from(
          new Set(
            [...botsRef.current, ...testWalletRef.current.bots]
              .filter(
                (b) =>
                  b.status === 'RUNNING' &&
                  (b.mode || 'PAPER') === 'PAPER' &&
                  b.strategy !== 'FUTURES_GRID'
              )
              .map((b) => b.pair)
          )
        );
        if (runningSpotPairs.length > 0) {
          await Promise.allSettled(
            runningSpotPairs.slice(0, 12).map(async (pair) => {
              const [depthRes, bookTickerRes] = await Promise.all([
                fetchLiveSpotOrderBookResult(pair, 20),
                fetchBinanceBookTicker(pair),
              ]);
              if (depthRes.status === 'LIVE') {
                orderBooksBySymbolRef.current.set(pair, depthRes.data);
              } else {
                // Reject stale or unavailable order books rather than silently substituting fallback data
                orderBooksBySymbolRef.current.delete(pair);
              }
              if (bookTickerRes.status === 'LIVE') {
                bookTickersBySymbolRef.current.set(pair, bookTickerRes.data);
              } else {
                bookTickersBySymbolRef.current.delete(pair);
              }
            })
          );
        }

        // Refresh live USD-M Futures funding rates every 60s when Futures bots hold positions or are running
        const hasRunningFuturesBots = botsRef.current.some(
          (b) => b.status === 'RUNNING' && b.strategy === 'FUTURES_GRID'
        );
        if (hasRunningFuturesBots && Date.now() - lastFundingRatesFetchAtRef.current >= 55_000) {
          lastFundingRatesFetchAtRef.current = Date.now();
          try {
            const fRes = await fetch('/api/market/futures-funding');
            if (fRes.ok) {
              const fJson = await fRes.json();
              if (fJson?.rates && typeof fJson.rates === 'object') {
                const nextMap = new Map<string, number>();
                for (const [k, v] of Object.entries(fJson.rates)) {
                  const num = Number(v);
                  if (Number.isFinite(num)) {
                    nextMap.set(k.toUpperCase(), num);
                  }
                }
                futuresFundingRatesRef.current = nextMap;
              }
            }
          } catch {
            // Retain previously cached funding rates if offline temporarily
          }
        }

        // Detect major price swings on active bot pairs & major market leaders
        if (updatedTickersList.length > 0) {
          const watchedSymbols = new Set<string>([
            'BTC/USDT',
            'ETH/USDT',
            'SOL/USDT',
            'BNB/USDT',
            'XRP/USDT',
            ...botsRef.current.filter((b) => b.status === 'RUNNING').map((b) => b.pair),
          ]);
          const priceMoveThreshold =
            profileRef.current?.notifications?.priceMoveThresholdPct ?? 3.5;
          const bigMoves = detectSignificantPriceMoves({
            tickers: updatedTickersList,
            watchedSymbols,
            baselines: priceAlertBaselinesRef.current,
            lastAlertedAt: priceAlertLastSentRef.current,
            thresholdPct: priceMoveThreshold,
            nowMs,
          });
          for (const mv of bigMoves) {
            const sign = mv.movePct >= 0 ? '+' : '';
            showToast(
              `${mv.direction === 'SURGE' ? '📈' : '📉'} ${mv.symbol} moved ${sign}${mv.movePct.toFixed(2)}% ($${mv.currentPrice.toLocaleString()})`
            );
            dispatchRealtimeTelegramAlert(
              'PRICE_MOVE',
              `${mv.symbol} ${sign}${mv.movePct.toFixed(2)}%`,
              formatPriceMoveTelegramMessage(mv, profileRef.current?.language || 'en')
            );
          }

          // Auto-evaluate bots immediately on fresh Binance market data & Spot order books
          runBotExecutionCycle(updatedTickersList);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch live tickers:', err);
    } finally {
      liveTickerInFlightRef.current = false;
      if (showNotification) {
        setIsLiveSyncing(false);
      }
    }
  };

  // Initial fetch and fast 4-second polling for continuous live Binance market updates (pauses cleanly when tab hidden)
  useEffect(() => {
    fetchLiveTickers(false);
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchLiveTickers(false);
    }, 4000);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        fetchLiveTickers(false);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    return () => {
      clearInterval(pollInterval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);



  // Background Binance OHLCV Candlestick Chart Analyzer for all active RUNNING bots (PAPER / DEMO / LIVE)
  const refreshChartAnalysisForRunningBots = async (forceSymbols?: string[]) => {
    const runningSpotSet = new Set<string>();
    const runningFuturesSet = new Set<string>();
    for (const b of [...botsRef.current, ...testWalletRef.current.bots]) {
      if (b.status !== 'RUNNING') continue;
      if (b.strategy === 'FUTURES_GRID') runningFuturesSet.add(b.pair);
      else runningSpotSet.add(b.pair);
    }
    for (const sym of forceSymbols || []) {
      if (botsRef.current.some((b) => b.pair === sym && b.strategy === 'FUTURES_GRID')) {
        runningFuturesSet.add(sym);
      } else {
        runningSpotSet.add(sym);
      }
    }

    const targets: Array<{
      symbol: string;
      marketKind: 'SPOT' | 'FUTURES';
      timeframe: '5m' | '15m';
      cacheKey: string;
      candleLimit: number;
    }> = [];
    runningFuturesSet.forEach((symbol) => {
      targets.push({
        symbol,
        marketKind: 'FUTURES',
        timeframe: '15m',
        cacheKey: `${symbol}:FUTURES`,
        candleLimit: 80,
      });
    });
    runningSpotSet.forEach((symbol) => {
      targets.push({
        symbol,
        marketKind: 'SPOT',
        timeframe: '5m',
        cacheKey: symbol,
        candleLimit: 60,
      });
    });

    if (targets.length === 0) return;

    const now = Date.now();
    const staleTargets = targets.filter((item) => {
      if (chartAnalysisInFlightRef.current.has(item.cacheKey)) return false;
      const cached = chartAnalysisCacheRef.current.get(item.cacheKey);
      const isForced = Boolean(forceSymbols?.includes(item.symbol));
      if (!cached) return true;
      return isForced ? now - cached.fetchedAt > 8000 : now - cached.fetchedAt > 25000;
    });

    if (staleTargets.length === 0) return;

    const uncachedFirst = [...staleTargets].sort((a, b) => {
      const aHas = chartAnalysisCacheRef.current.has(a.cacheKey) ? 1 : 0;
      const bHas = chartAnalysisCacheRef.current.has(b.cacheKey) ? 1 : 0;
      return aHas - bHas;
    });
    const batchLimit = forceSymbols && forceSymbols.length > 0 ? Math.max(6, Math.min(12, forceSymbols.length)) : 8;
    const batch = uncachedFirst.slice(0, batchLimit);
    await Promise.allSettled(
      batch.map(async (item) => {
        chartAnalysisInFlightRef.current.add(item.cacheKey);
        try {
          const [candleRes, orderbook] = await Promise.all([
            fetchRealCandles(item.symbol, item.timeframe, item.candleLimit, item.marketKind),
            fetchLiveOrderBook(item.symbol, 8, item.marketKind).catch(() => null),
          ]);
          // Do not cache synthetic/FALLBACK candles as genuine chart signals
          if (candleRes.candles.length >= 20 && candleRes.source !== 'FALLBACK') {
            const analysis = analyzeRealMarket({
              symbol: item.symbol,
              timeframe: item.timeframe,
              candles: candleRes.candles,
              orderbook,
            });
            chartAnalysisCacheRef.current.set(item.cacheKey, {
              analysis,
              fetchedAt: Date.now(),
            });
          }
        } catch {
          // Non-fatal: wait for genuine Binance market feed
        } finally {
          chartAnalysisInFlightRef.current.delete(item.cacheKey);
        }
      })
    );
  };

  const runningBotsChartKey = bots
    .filter((b) => b.status === 'RUNNING')
    .map((b) => `${b.id}:${b.pair}:${b.strategy}`)
    .join('|');

  useEffect(() => {
    const initialChartTimer = setTimeout(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void refreshChartAnalysisForRunningBots();
      }
    }, 150);
    const chartInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshChartAnalysisForRunningBots();
    }, 20000);
    return () => {
      clearTimeout(initialChartTimer);
      clearInterval(chartInterval);
    };
  }, [runningBotsChartKey]);

  const mergeServerBotsIntoLocal = (
    localBots: BotModel[],
    serverBots: BotModel[],
    deletedBotIds: Set<string>
  ): BotModel[] => {
    const isHardPaused = (bot: BotModel): boolean =>
      bot.status === 'PAUSED' &&
      (bot.pausedBy === 'TRADE_COMPLETE' ||
        bot.pausedBy === 'BOT_LOSS_LIMIT' ||
        bot.pausedBy === 'CIRCUIT_BREAKER' ||
        bot.pauseReason === 'TRADE_COMPLETE' ||
        bot.pauseReason === 'BOT_LOSS_LIMIT' ||
        bot.pauseReason === 'CIRCUIT_BREAKER' ||
        String(bot.pauseReason || '').startsWith('Auto-paused'));

    const map = new Map<string, BotModel>();
    for (const lb of localBots) {
      if (lb?.id && !deletedBotIds.has(lb.id)) {
        map.set(lb.id, lb);
      }
    }
    for (const sb of serverBots) {
      if (!sb?.id || deletedBotIds.has(sb.id)) continue;
      const existing = map.get(sb.id);
      if (!existing) {
        map.set(sb.id, sb);
        continue;
      }
      const exReset = existing.statsResetAtMs || 0;
      const sbReset = sb.statsResetAtMs || 0;
      if (exReset > sbReset) continue;
      if (sbReset > exReset) {
        map.set(sb.id, sb);
        continue;
      }
      const sbTs = Date.parse(sb.lastActivityAt || '') || 0;
      const exTs = Date.parse(existing.lastActivityAt || '') || 0;
      const sbStartedMs = Date.parse(sb.startedAt || '') || 0;
      const exStartedMs = Date.parse(existing.startedAt || '') || 0;
      const sbCount = sb.tradesExecuted || 0;
      const exCount = existing.tradesExecuted || 0;

      const sbClosedPos =
        sbCount >= exCount &&
        ((!sb.futuresPosition && Boolean(existing.futuresPosition)) ||
          (!sb.openPosition && Boolean(existing.openPosition)));
      const exClosedPos =
        sbCount <= exCount &&
        ((!existing.futuresPosition && Boolean(sb.futuresPosition)) ||
          (!existing.openPosition && Boolean(sb.openPosition)));

      const sameFutPos =
        Boolean(existing.futuresPosition?.id) &&
        existing.futuresPosition?.id === sb.futuresPosition?.id;
      const exTpScore =
        (existing.futuresPosition?.tp1Hit ? 1 : 0) + (existing.futuresPosition?.tp2Hit ? 2 : 0);
      const sbTpScore =
        (sb.futuresPosition?.tp1Hit ? 1 : 0) + (sb.futuresPosition?.tp2Hit ? 2 : 0);
      const exMoreProgress = sbCount === exCount && sameFutPos && exTpScore > sbTpScore;
      const sbMoreProgress = sbCount === exCount && sameFutPos && sbTpScore > exTpScore;

      const explicitSbResume = sbStartedMs > exTs + 500 && sbTs >= exTs;
      const explicitExResume = exStartedMs > sbTs + 500 && exTs >= sbTs;

      const exAutoPaused =
        sbCount === exCount &&
        isHardPaused(existing) &&
        sb.status === 'RUNNING' &&
        !explicitSbResume;
      const sbAutoPaused =
        sbCount === exCount &&
        isHardPaused(sb) &&
        existing.status === 'RUNNING' &&
        !explicitExResume;

      const mergedKeys = Array.from(
        new Set([...(existing.processedSignalKeys || []), ...(sb.processedSignalKeys || [])])
      ).slice(-120);

      if (exClosedPos || exAutoPaused || exMoreProgress) {
        if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
          map.set(sb.id, { ...existing, processedSignalKeys: mergedKeys });
        }
        continue;
      }
      if (
        sbClosedPos ||
        sbAutoPaused ||
        sbMoreProgress ||
        sbCount > exCount ||
        sbTs > exTs ||
        (sbCount === exCount && sbTs === exTs && sb.status !== existing.status && sb.status === 'PAUSED')
      ) {
        map.set(sb.id, { ...sb, processedSignalKeys: mergedKeys });
      } else if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        map.set(sb.id, { ...existing, processedSignalKeys: mergedKeys });
      }
    }
    return Array.from(map.values());
  };

  const applyServerRunnerStateMerge = (
    serverState: ServerRunnerClientState,
    showWakeToast: boolean
  ): boolean => {
    const prevKnownRev = knownServerRevisionRef.current;
    const nextServerRev = Number(serverState.serverRevision || 0);
    knownServerRevisionRef.current = Math.max(prevKnownRev, nextServerRev);

    const uidScope = firebaseUser?.uid;
    if (Array.isArray(serverState.deletedBotIds) && serverState.deletedBotIds.length > 0) {
      if (!tradingSyncTrackerRef.current.deletedBotIds) {
        tradingSyncTrackerRef.current.deletedBotIds = new Set<string>();
      }
      serverState.deletedBotIds.forEach((id) => {
        if (id) {
          locallyDeletedBotIdsRef.current.add(id);
          tradingSyncTrackerRef.current.deletedBotIds!.add(id);
        }
      });
      storage.addDeletedBotIds(serverState.deletedBotIds, uidScope);
    }
    if (Array.isArray(serverState.deletedOrderIds) && serverState.deletedOrderIds.length > 0) {
      serverState.deletedOrderIds.forEach((id) => {
        if (id) locallyDeletedOrderIdsRef.current.add(id);
      });
      storage.addDeletedOrderIds(serverState.deletedOrderIds, uidScope);
    }
    if (serverState.historyClearedAtMap && typeof serverState.historyClearedAtMap === 'object') {
      (['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).forEach((scope) => {
        const val = Number(serverState.historyClearedAtMap?.[scope]);
        if (Number.isFinite(val) && val > (historyClearedAtRef.current[scope] || 0)) {
          historyClearedAtRef.current = { ...historyClearedAtRef.current, [scope]: val };
          storage.saveHistoryClearedAt(scope, val, uidScope);
        }
      });
    }

    const serverAhead = nextServerRev > prevKnownRev;
    let anythingChanged = false;
    let newOrdersCount = 0;

    if (Array.isArray(serverState.orders)) {
      const prevIds = new Set(ordersRef.current.map((o) => o.id));
      const mergedOrders = mergeOrdersById(
        ordersRef.current,
        serverState.orders,
        locallyDeletedOrderIdsRef.current,
        historyClearedAtRef.current
      );
      newOrdersCount = mergedOrders.filter((o) => o?.id && !prevIds.has(o.id)).length;
      if (
        newOrdersCount > 0 ||
        mergedOrders.length !== ordersRef.current.length ||
        mergedOrders.some((o, i) => o.status !== ordersRef.current[i]?.status)
      ) {
        ordersRef.current = mergedOrders;
        setOrders(mergedOrders);
        storage.saveOrders(mergedOrders);
        anythingChanged = true;
      }
    }

    const patch = serverState.profilePatch;
    let effectiveProtection = profileRef.current.dailyLossProtection;
    if (patch?.dailyLossProtection) {
      effectiveProtection = patch.dailyLossProtection;
    }

    let nextBotsSnapshot = botsRef.current;
    let botsWereUpdatedFromServer = false;
    if (Array.isArray(serverState.bots)) {
      const mergedBots =
        !hasExplicitLocalBotsRef.current && nextServerRev >= 1
          ? serverState.bots.filter(
              (b) => Boolean(b?.id) && !locallyDeletedBotIdsRef.current.has(b.id)
            )
          : mergeServerBotsIntoLocal(
              botsRef.current,
              serverState.bots,
              locallyDeletedBotIdsRef.current
            );
      if (nextServerRev >= 1 || serverState.bots.length > 0) {
        hasExplicitLocalBotsRef.current = true;
      }
      const changedBots =
        mergedBots.length !== botsRef.current.length ||
        mergedBots.some((b, idx) => {
          const cur = botsRef.current[idx];
          return (
            !cur ||
            cur.id !== b.id ||
            cur.tradesExecuted !== b.tradesExecuted ||
            cur.status !== b.status ||
            cur.lastActivityAt !== b.lastActivityAt ||
            cur.totalPnL !== b.totalPnL
          );
        });
      if (changedBots) {
        nextBotsSnapshot = mergedBots;
        botsWereUpdatedFromServer = true;
      }
    }

    const cbMergeRec = reconcileDailyLossCircuitBreaker({
      bots: nextBotsSnapshot,
      protection: effectiveProtection,
      orders: ordersRef.current,
      fallbackMode: modeRef.current,
      timeZone: profileRef.current.timezone || getActiveTimeZone(),
      profile: {
        ...profileRef.current,
        ...(patch || {}),
      },
    });
    const futPortRec = reconcileFuturesPaperPortfolio({
      bots: cbMergeRec.bots,
      orders: ordersRef.current,
      profile: {
        futuresPaperBalance:
          typeof patch?.futuresPaperBalance === 'number'
            ? patch.futuresPaperBalance
            : profileRef.current.futuresPaperBalance,
        futuresPaperInitialBalance:
          typeof patch?.futuresPaperInitialBalance === 'number'
            ? patch.futuresPaperInitialBalance
            : profileRef.current.futuresPaperInitialBalance,
      },
    });
    if (futPortRec.removedDuplicateOrderIds.length > 0) {
      futPortRec.removedDuplicateOrderIds.forEach((id) => locallyDeletedOrderIdsRef.current.add(id));
      storage.addDeletedOrderIds(futPortRec.removedDuplicateOrderIds, firebaseUser?.uid);
      ordersRef.current = futPortRec.orders;
      setOrders(futPortRec.orders);
      storage.saveOrders(futPortRec.orders);
      anythingChanged = true;
    }

    if (botsWereUpdatedFromServer || cbMergeRec.botsChanged || futPortRec.changed) {
      botsRef.current = futPortRec.bots;
      setBots(futPortRec.bots);
      storage.saveBots(futPortRec.bots);
      anythingChanged = true;
    }

    if (
      (patch && (serverAhead || newOrdersCount > 0 || botsWereUpdatedFromServer)) ||
      cbMergeRec.protectionChanged ||
      futPortRec.changed
    ) {
      const curProf = profileRef.current;
      const nextWallets = patch?.wallets
        ? { ...(curProf.wallets || {}), ...patch.wallets }
        : { ...(curProf.wallets || {}) };
      const nextSpotHoldings = patch?.spotHoldings
        ? { ...(curProf.spotHoldings || {}), ...patch.spotHoldings }
        : { ...(curProf.spotHoldings || {}) };
      const hasRealDemoKeySrv = exchangeKeysRef.current.some(
        (k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet)
      );
      const hasRealLiveKeySrv = exchangeKeysRef.current.some(
        (k) => hasRealExchangeCredentials(k) && !Boolean(k.isTestnet)
      );
      const hasDemoActivitySrv =
        futPortRec.bots.some((b) => b.mode === 'DEMO') ||
        futPortRec.orders.some((o) => o.mode === 'DEMO');
      const hasLiveActivitySrv =
        futPortRec.bots.some((b) => b.mode === 'LIVE') ||
        futPortRec.orders.some((o) => o.mode === 'LIVE');

      const forceZeroDemo =
        !hasRealDemoKeySrv &&
        !hasDemoActivitySrv &&
        (patch?.demoBalance === 32450.2 ||
          patch?.demoBalance === 50000 ||
          curProf.demoBalance === 32450.2 ||
          curProf.demoBalance === 50000);
      const forceZeroLive =
        !hasRealLiveKeySrv &&
        !hasLiveActivitySrv &&
        (patch?.liveBalance === 12500 ||
          patch?.liveBalance === 50000 ||
          curProf.liveBalance === 12500 ||
          curProf.liveBalance === 50000);

      if (forceZeroDemo) {
        delete nextWallets.DEMO;
        delete nextSpotHoldings.DEMO;
      }
      if (forceZeroLive) {
        delete nextWallets.LIVE;
        delete nextSpotHoldings.LIVE;
      }

      const patchDemoVal = forceZeroDemo
        ? 0
        : typeof patch?.demoBalance === 'number'
        ? patch.demoBalance
        : undefined;
      const patchLiveVal = forceZeroLive
        ? 0
        : typeof patch?.liveBalance === 'number'
        ? patch.liveBalance
        : undefined;

      const mergedProfileBase: UserProfile = {
        ...curProf,
        serverAutoRunEnabled: serverState.enabled,
        ...(typeof patch?.paperBalance === 'number' ? { paperBalance: patch.paperBalance } : {}),
        futuresPaperBalance: futPortRec.futuresPaperBalance,
        futuresPaperInitialBalance: futPortRec.futuresPaperInitialBalance,
        ...(typeof patchDemoVal === 'number' ? { demoBalance: patchDemoVal } : {}),
        ...(typeof patchLiveVal === 'number' ? { liveBalance: patchLiveVal } : {}),
        ...(serverAhead &&
        patch?.autoSpotPilot &&
        (!curProf.autoSpotPilot ||
          Number(patch.autoSpotPilot.updatedAt || 0) >= Number(curProf.autoSpotPilot?.updatedAt || 0))
          ? { autoSpotPilot: patch.autoSpotPilot }
          : {}),
        ...(serverAhead &&
        patch?.autoFuturesPilot &&
        (!curProf.autoFuturesPilot ||
          Number(patch.autoFuturesPilot.updatedAt || 0) >= Number(curProf.autoFuturesPilot?.updatedAt || 0))
          ? { autoFuturesPilot: patch.autoFuturesPilot }
          : {}),
        wallets: nextWallets,
        spotHoldings: nextSpotHoldings,
        dailyLossProtection: cbMergeRec.protection,
      };
      const rawReconciledPaperWallet = ensureModeWallet(
        mergedProfileBase,
        'PAPER',
        futPortRec.bots,
        futPortRec.orders
      );
      const reconciledPaperWallet = reconcileOrphanedWalletLocks(
        rawReconciledPaperWallet,
        futPortRec.bots,
        { releaseAllUnbackedReservations: true }
      ).wallet;
      const mergedProfile: UserProfile = {
        ...mergedProfileBase,
        paperBalance: roundDec(reconciledPaperWallet.availableUsdt, 2),
        wallets: {
          ...(mergedProfileBase.wallets || {}),
          PAPER: reconciledPaperWallet,
        },
        spotHoldings: {
          ...(mergedProfileBase.spotHoldings || {}),
          PAPER: reconciledPaperWallet.holdings,
        },
      };
      profileRef.current = mergedProfile;
      setProfile(mergedProfile);
      storage.saveProfile(mergedProfile);
      anythingChanged = true;

      if (firebaseUser?.uid && userAccount?.accountStatus === 'APPROVED') {
        syncApprovedUserBalances(firebaseUser.uid, {
          displayName: mergedProfile.name,
          paperBalance: mergedProfile.paperBalance,
          demoBalance: mergedProfile.demoBalance ?? 0,
          liveBalance: mergedProfile.liveBalance ?? 0,
        }).catch(() => {});
      }
    }

    if (anythingChanged) {
      saveLastBackgroundTickTime(Date.now());
      if (showWakeToast && newOrdersCount > 0) {
        showToast(
          `☁️ Server Auto-Runner synced ${newOrdersCount} background trade(s) while screen was off!`
        );
      }
    }
    return anythingChanged;
  };

  const pullAndMergeServerRunnerState = async (showWakeToast: boolean): Promise<boolean> => {
    if (!firebaseUser || !isAccountApproved) return false;
    if (serverPullInFlightRef.current) return false;
    serverPullInFlightRef.current = true;
    try {
      const token = await firebaseUser.getIdToken().catch(() => null);
      if (token) cachedIdTokenRef.current = token;
      const res = await fetchServerAutoRunnerState();
      if (res?.hasSession && res.state) {
        return applyServerRunnerStateMerge(res.state, showWakeToast);
      }
      return false;
    } catch {
      return false;
    } finally {
      serverPullInFlightRef.current = false;
    }
  };

  const pushSnapshotToServerRunner = async (params: {
    syncReason: 'HEARTBEAT' | 'VISIBILITY_HIDE' | 'USER_ACTION';
    clientVisible: boolean;
    keepalive?: boolean;
  }) => {
    if (!firebaseUser || !approvedRef.current) return;
    if (!cachedIdTokenRef.current) {
      const tok = await firebaseUser.getIdToken().catch(() => null);
      if (tok) cachedIdTokenRef.current = tok;
    }
    const res = await syncServerAutoRunner({
      clientVisible: params.clientVisible,
      autoTradeEnabled: autoTradeRef.current,
      activeMode: modeRef.current,
      enabled: profileRef.current.serverAutoRunEnabled !== false,
      knownServerRevision: knownServerRevisionRef.current,
      syncReason: params.syncReason,
      bots: botsRef.current,
      orders: ordersRef.current,
      profile: profileRef.current,
      exchangeKeys: exchangeKeysRef.current,
      clearExchangeKeys: explicitlyClearedExchangeKeysRef.current,
      deletedBotIds: Array.from(locallyDeletedBotIdsRef.current),
      deletedOrderIds: Array.from(locallyDeletedOrderIdsRef.current),
      historyClearedAtMap: historyClearedAtRef.current,
      keepalive: params.keepalive,
      cachedToken: cachedIdTokenRef.current,
    });
    if (res?.success) {
      if (explicitlyClearedExchangeKeysRef.current && exchangeKeysRef.current.length === 0) {
        explicitlyClearedExchangeKeysRef.current = false;
      }
      if (res.needsClientPull) {
        void pullAndMergeServerRunnerState(true);
      } else if (typeof res.serverRevision === 'number') {
        knownServerRevisionRef.current = Math.max(knownServerRevisionRef.current, res.serverRevision);
      }
    }
  };

  // Refresh cached Firebase ID token for synchronous keepalive background handoff
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) {
      cachedIdTokenRef.current = null;
      return;
    }
    let cancelled = false;
    const refreshTok = () => {
      firebaseUser
        .getIdToken()
        .then((tok) => {
          if (!cancelled && tok) cachedIdTokenRef.current = tok;
        })
        .catch(() => {});
    };
    refreshTok();
    const tokInterval = setInterval(refreshTok, 15 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(tokInterval);
    };
  }, [firebaseUser?.uid, isAccountApproved]);

  // Initial pull-before-push when authenticated user enters app
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) {
      initialServerPullCompletedRef.current = false;
      return;
    }
    let cancelled = false;
    initialServerPullCompletedRef.current = false;
    void (async () => {
      await pullAndMergeServerRunnerState(true);
      if (!cancelled) {
        initialServerPullCompletedRef.current = true;
        saveLastBackgroundTickTime(Date.now());
        if (hasExplicitLocalBotsRef.current && botsRef.current.length > 0) {
          void syncTradingBotsToFirestore(
            firebaseUser.uid,
            botsRef.current,
            tradingSyncTrackerRef.current
          ).catch(() => {});
        }
        await pushSnapshotToServerRunner({
          syncReason: 'HEARTBEAT',
          clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid, isAccountApproved]);

  // Debounced push of user-initiated state edits & periodic 10s visible heartbeat to Server Auto-Runner
  useEffect(() => {
    if (!firebaseUser || !isAccountApproved || !initialServerPullCompletedRef.current) return;
    const timer = setTimeout(() => {
      if (!initialServerPullCompletedRef.current) return;
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [
    firebaseUser?.uid,
    isAccountApproved,
    mode,
    bots,
    orders,
    profile.paperBalance,
    profile.futuresPaperBalance,
    profile.demoBalance,
    profile.liveBalance,
    profile.dailyLossProtection,
    profile.panicKillSwitchActive,
    profile.notifications,
    profile.serverAutoRunEnabled,
    profile.autoSpotPilot,
    profile.autoFuturesPilot,
    exchangeKeys,
    isAutoTradeEnabled,
  ]);

  useEffect(() => {
    if (!firebaseUser || !isAccountApproved) return;
    const hbInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void pushSnapshotToServerRunner({
        syncReason: 'HEARTBEAT',
        clientVisible: true,
      });
    }, 10_000);

    const handlePageHide = () => {
      void pushSnapshotToServerRunner({
        syncReason: 'VISIBILITY_HIDE',
        clientVisible: false,
        keepalive: true,
      });
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        // Phone display locked / app backgrounded -> hand off to Cloud Server immediately
        void pushSnapshotToServerRunner({
          syncReason: 'VISIBILITY_HIDE',
          clientVisible: false,
          keepalive: true,
        });
      } else {
        // Phone display unlocked -> pull server background state before resuming heartbeats
        void pullAndMergeServerRunnerState(true).then(() => {
          saveLastBackgroundTickTime(Date.now());
          void pushSnapshotToServerRunner({
            syncReason: 'HEARTBEAT',
            clientVisible: true,
          });
        });
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(hbInterval);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [firebaseUser?.uid, isAccountApproved]);

  // Periodic bot strategy evaluation with Web Worker background heartbeat & Server Auto-Runner handoff
  useEffect(() => {
    if (!isAutoTradeEnabled) return;

    // 1. Pull server trades first if authenticated; fallback to local catch-up only when server auto-run is disabled
    const lastTick = getLastBackgroundTickTime();
    if (!firebaseUser || !isAccountApproved || profileRef.current.serverAutoRunEnabled === false) {
      const missed = calculateMissedTickCycles(lastTick, 3000);
      if (missed > 0) {
        for (let i = 0; i < missed; i++) {
          runBotExecutionCycle();
        }
        showToast(`⚡ Background Trade Engine: Reconnected & caught up ${missed} offline bot cycle(s)!`);
      }
    }
    saveLastBackgroundTickTime(Date.now());

    // 2. Spawn Background Web Worker via inline Blob (immune to HTML fallback/SW/network errors) with timer fallback
    let worker: Worker | null = null;
    let workerBlobUrl: string | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    const startFallbackTimer = () => {
      if (fallbackInterval) return;
      fallbackInterval = setInterval(() => {
        runBotExecutionCycle();
      }, 3000);
    };

    try {
      const workerCode = `
        let timerId = null;
        self.onmessage = function (e) {
          if (e.data && e.data.command === 'start') {
            const intervalMs = (e.data && e.data.intervalMs) || 3000;
            if (timerId) clearInterval(timerId);
            timerId = setInterval(function () {
              self.postMessage({ type: 'tick', timestamp: Date.now() });
            }, intervalMs);
          } else if (e.data && e.data.command === 'stop') {
            if (timerId) clearInterval(timerId);
            timerId = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      workerBlobUrl = URL.createObjectURL(blob);
      worker = new Worker(workerBlobUrl);
      worker.onmessage = (e) => {
        if (e.data && e.data.type === 'tick') {
          if (typeof document !== 'undefined' && document.hidden && firebaseUser && approvedRef.current && profileRef.current.serverAutoRunEnabled !== false) {
            return;
          }
          runBotExecutionCycle();
        }
      };
      worker.onerror = (err) => {
        err.preventDefault?.();
        if (worker) {
          worker.terminate();
          worker = null;
        }
        startFallbackTimer();
      };
      worker.postMessage({ command: 'start', intervalMs: 3000 });
    } catch {
      startFallbackTimer();
    }

    const handleVisibilityOrOnline = async () => {
      if (firebaseUser && approvedRef.current && profileRef.current.serverAutoRunEnabled !== false) {
        await pullAndMergeServerRunnerState(true);
        saveLastBackgroundTickTime(Date.now());
        void pushSnapshotToServerRunner({
          syncReason: 'HEARTBEAT',
          clientVisible: true,
        });
        return;
      }
      const missedCycles = calculateMissedTickCycles(getLastBackgroundTickTime(), 3000);
      if (missedCycles > 0) {
        for (let i = 0; i < missedCycles; i++) {
          runBotExecutionCycle();
        }
        showToast(`⚡ Background Trade Engine: Resumed & caught up ${missedCycles} cycle(s)!`);
      }
      saveLastBackgroundTickTime(Date.now());
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        void pushSnapshotToServerRunner({
          syncReason: 'VISIBILITY_HIDE',
          clientVisible: false,
          keepalive: true,
        });
      } else {
        void handleVisibilityOrOnline();
      }
    };

    window.addEventListener('online', handleVisibilityOrOnline);
    window.addEventListener('focus', handleVisibilityOrOnline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (worker) {
        worker.postMessage({ command: 'stop' });
        worker.terminate();
      }
      if (workerBlobUrl) {
        URL.revokeObjectURL(workerBlobUrl);
      }
      if (fallbackInterval) clearInterval(fallbackInterval);
      window.removeEventListener('online', handleVisibilityOrOnline);
      window.removeEventListener('focus', handleVisibilityOrOnline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [isAutoTradeEnabled, profile.panicKillSwitchActive, profile.dailyLossProtection?.isCircuitBreakerTripped, mode, firebaseUser?.uid, isAccountApproved]);

  // Reactive invariant guard: ensures NO eligible bot stays RUNNING once daily, consecutive, or portfolio % loss limit is hit
  useEffect(() => {
    const rec = reconcileDailyLossCircuitBreaker({
      bots: botsRef.current,
      protection: profileRef.current.dailyLossProtection,
      orders: ordersRef.current,
      fallbackMode: modeRef.current,
      timeZone: profileRef.current.timezone || getActiveTimeZone(),
      profile: profileRef.current,
    });
    if (!rec.botsChanged && !rec.protectionChanged) return;
    if (rec.botsChanged) {
      botsRef.current = rec.bots;
      setBots(rec.bots);
      storage.saveBots(rec.bots);
    }
    if (rec.protectionChanged) {
      handleSaveProfile({
        ...profileRef.current,
        dailyLossProtection: rec.protection,
      });
    }
    if (rec.trippedNow || rec.pausedCount > 0) {
      const msg =
        rec.tripReason ||
        rec.protection.trippedReason ||
        `Daily loss limit reached (${rec.protection.currentDayLosses}/${rec.protection.maxLossesPerDay} losses)`;
      showToast(`🛑 CIRCUIT BREAKER: ${msg} · Paused ${rec.pausedCount} running bot(s).`);
    }
  }, [
    bots,
    orders,
    profile.maxDailyLossLimit,
    profile.timezone,
    profile.dailyLossProtection?.enabled,
    profile.dailyLossProtection?.maxLossesPerDay,
    profile.dailyLossProtection?.currentDayLosses,
    profile.dailyLossProtection?.consecutiveLosses,
    profile.dailyLossProtection?.consecutiveLossLimit,
    profile.dailyLossProtection?.autoPauseBots,
    profile.dailyLossProtection?.isCircuitBreakerTripped,
    profile.dailyLossProtection?.lastLossDate,
    profile.dailyLossProtection?.lastResetAtMs,
  ]);

  const getBalanceForMode = (prof: UserProfile, targetMode: Mode): number => {
    if (targetMode === 'LIVE') return prof.liveBalance ?? 0;
    if (targetMode === 'DEMO') return prof.demoBalance ?? 0;
    return prof.paperBalance;
  };

  const ensureModeWallet = (
    prof: UserProfile,
    targetMode: Mode,
    currentBots: BotModel[] = botsRef.current,
    currentOrders: Order[] = ordersRef.current
  ): WalletAccount => {
    const currentBal = getBalanceForMode(prof, targetMode);
    const initialDeposit =
      targetMode === 'PAPER'
        ? (prof.initialPaperBalance ?? currentBal)
        : currentBal;
    const explicitHoldings = prof.spotHoldings?.[targetMode];
    const holdings =
      explicitHoldings !== undefined
        ? explicitHoldings
        : reconstructSpotHoldingsFromOrders(currentOrders, currentBots, targetMode);

    const bootstrapped = bootstrapWalletAccount({
      existingWallet: prof.wallets?.[targetMode],
      mode: targetMode,
      currentBalance: currentBal,
      initialDeposit,
      existingHoldings: holdings,
    });
    const withHoldings = reconcileSpotWalletWithOpenBots(bootstrapped, currentBots);
    return targetMode === 'PAPER'
      ? reconcileMissingSpotBuyFillEntries(withHoldings, currentBots, currentOrders)
      : withHoldings;
  };

  // Save changes to local storage, keep wallet ledger synchronized with external cash adjustments, and sync approved balances to Firestore
  const handleSaveProfile = (newProfile: UserProfile) => {
    const prevProfile = profileRef.current;
    const nextWallets: Partial<Record<Mode, WalletAccount>> = {
      ...(newProfile.wallets || {}),
    };

    for (const m of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
      const targetWallet = newProfile.wallets?.[m];
      const prevWallet = prevProfile.wallets?.[m];
      const targetCash = getBalanceForMode(newProfile, m);

      if (targetWallet && targetWallet === prevWallet) {
        const diff = roundDec(targetCash - targetWallet.availableUsdt, 2);
        if (Math.abs(diff) > 0.009) {
          const adj = adjustWalletCash(targetWallet, {
            amountDelta: diff,
            type: 'BALANCE_ADJUSTMENT',
            note: `External ${m} balance adjustment (${diff >= 0 ? '+' : '-'}$${formatCurrency(Math.abs(diff))} USDT)`,
          });
          if (adj.ok) {
            nextWallets[m] = adj.wallet;
          }
        }
      }
    }

    const resolvedTimeZone = setActiveTimeZone(newProfile.timezone);
    const finalProfile: UserProfile = {
      ...newProfile,
      timezone: resolvedTimeZone,
      wallets: Object.keys(nextWallets).length > 0 ? nextWallets : newProfile.wallets,
    };

    profileRef.current = finalProfile;
    setProfile(finalProfile);
    storage.saveProfile(finalProfile);
    const balanceOrNameChanged =
      prevProfile.name !== finalProfile.name ||
      prevProfile.paperBalance !== finalProfile.paperBalance ||
      (prevProfile.demoBalance ?? 0) !== (finalProfile.demoBalance ?? 0) ||
      (prevProfile.liveBalance ?? 0) !== (finalProfile.liveBalance ?? 0);
    if (balanceOrNameChanged && firebaseUser && userAccount?.accountStatus === 'APPROVED') {
      syncApprovedUserBalances(firebaseUser.uid, {
        displayName: finalProfile.name,
        paperBalance: finalProfile.paperBalance,
        demoBalance: finalProfile.demoBalance ?? 0,
        liveBalance: finalProfile.liveBalance ?? 0,
      }).catch(() => {});
    }

    const notificationsChanged =
      JSON.stringify(prevProfile.notifications) !== JSON.stringify(finalProfile.notifications);
    if (notificationsChanged && firebaseUser?.uid && firebaseUser.emailVerified) {
      void syncNotificationPrefsToFirestore(
        firebaseUser.uid,
        finalProfile.notifications,
        tradingSyncTrackerRef.current
      ).catch(() => {});
    }
  };

  // Client-side Daily Morning Greeting scheduler (runs immediately at app open in 05:00–11:59 local time)
  useEffect(() => {
    const checkAndSendMorningGreeting = () => {
      if (!authReady || !firebaseUser?.emailVerified) return;
      void dispatchMorningGreetingIfDue(false);
    };

    const initTimer = window.setTimeout(checkAndSendMorningGreeting, 350);
    const interval = window.setInterval(checkAndSendMorningGreeting, 5 * 60_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified, profile.notifications?.morningGreetingEnabled, profile.notifications?.telegramEnabled, profile.notifications?.telegramBotToken, profile.notifications?.telegramChatId, profile.notifications?.lastMorningGreetingDate]);

  const handleUpdateSimulatedBalance = (targetMode: 'PAPER' | 'DEMO', rawAmount: number) => {
    const parsed = Number(rawAmount);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const sanitized = Math.max(0, Math.min(100000000, Number(parsed.toFixed(2))));
    const baseProfile = profileRef.current;
    const modeWallet = ensureModeWallet(baseProfile, targetMode);
    const delta = roundDec(sanitized - modeWallet.availableUsdt, 8);
    const adj = adjustWalletCash(modeWallet, {
      amountDelta: delta,
      type: 'BALANCE_ADJUSTMENT',
      note: `Manual ${targetMode === 'DEMO' ? 'Demo API' : 'Paper Demo'} balance update to $${formatCurrency(sanitized)} USDT`,
    });
    const nextWallet = adj.ok ? adj.wallet : modeWallet;
    const nextAvailable = roundDec(nextWallet.availableUsdt, 2);

    const nextProfile: UserProfile = {
      ...baseProfile,
      paperBalance: targetMode === 'PAPER' ? nextAvailable : baseProfile.paperBalance,
      demoBalance: targetMode === 'DEMO' ? nextAvailable : baseProfile.demoBalance,
      wallets: {
        ...(baseProfile.wallets || {}),
        [targetMode]: nextWallet,
      },
      spotHoldings: {
        ...(baseProfile.spotHoldings || {}),
        [targetMode]: nextWallet.holdings,
      },
    };
    handleSaveProfile(nextProfile);
    showToast(
      `💰 ${targetMode === 'DEMO' ? 'Demo API' : 'Paper Demo'} available balance updated to $${sanitized.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
    );
  };

  const handleUpdateFuturesPaperBalance = (rawAmount: number) => {
    const parsed = Number(rawAmount);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const sanitized = Math.max(0, Math.min(100000000, Number(parsed.toFixed(2))));
    const baseProfile = profileRef.current;
    const curSummary = calculateFuturesPaperAccountSummary(
      botsRef.current,
      baseProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE,
      tickersRef.current,
      'PAPER'
    );
    const impliedInitial = roundDec(
      Math.max(0, sanitized + curSummary.lockedMargin - curSummary.realizedPnl),
      2
    );
    handleSaveProfile({
      ...baseProfile,
      futuresPaperBalance: sanitized,
      futuresPaperInitialBalance: impliedInitial,
    });
    showToast(
      `🔥 Futures Paper Margin updated to $${sanitized.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Virtual USDT`
    );
  };

  const handleSaveBots = (newBots: BotModel[]) => {
    hasExplicitLocalBotsRef.current = true;
    botsRef.current = newBots;
    setBots(newBots);
    storage.saveBots(newBots);
  };

  const handleSaveOrders = (newOrders: Order[]) => {
    ordersRef.current = newOrders;
    setOrders(newOrders);
    storage.saveOrders(newOrders);
  };

  const handleClearHistory = (scope: 'ALL' | Mode = 'ALL') => {
    const uidScope = firebaseUser?.uid;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const matchesScope = (m?: Mode, isDemo?: boolean): boolean => {
      if (scope === 'ALL') return true;
      const resolved: Mode = m || (isDemo ? 'PAPER' : 'LIVE');
      return resolved === scope;
    };

    const prevOrders = ordersRef.current;
    const removedOrders = prevOrders.filter((o) => matchesScope(o.mode, o.isDemo));
    const remainingOrders = scope === 'ALL'
      ? []
      : prevOrders.filter((o) => !matchesScope(o.mode, o.isDemo));

    const removedIds = removedOrders.map((o) => o.id).filter(Boolean);
    removedIds.forEach((id) => locallyDeletedOrderIdsRef.current.add(id));
    storage.addDeletedOrderIds(removedIds, uidScope);
    historyClearedAtRef.current = {
      ...historyClearedAtRef.current,
      [scope]: Math.max(historyClearedAtRef.current[scope] || 0, nowMs),
    };
    storage.saveHistoryClearedAt(scope, nowMs, uidScope);

    ordersRef.current = remainingOrders;
    setOrders(remainingOrders);
    if (remainingOrders.length === 0) {
      storage.clearOrders();
    } else {
      storage.saveOrders(remainingOrders);
    }

    // Reset historical scoreboard stats & logs on matching bots while keeping active open positions & holdings intact
    const resetBots: BotModel[] = botsRef.current.map((b) => {
      const botMode: Mode = b.mode || 'PAPER';
      if (scope !== 'ALL' && botMode !== scope) return b;
      return {
        ...b,
        totalPnL: 0,
        pnlPercent: 0,
        winCount: 0,
        lossCount: 0,
        tradesExecuted: 0,
        dailyLosses: 0,
        logs: [],
        statsResetAtMs: nowMs,
        lastExecutionTimestamp: nowMs,
        lastActivityAt: nowIso,
      };
    });
    handleSaveBots(resetBots);

    // Clear settled external trades matching scope so Profit & Performance Hub resets cleanly too
    updateExternalPlatforms((prev) => ({
      ...prev,
      trades: prev.trades.filter((t) => {
        if (t.status !== 'SETTLED') return true;
        return scope !== 'ALL' && (t.mode || 'PAPER') !== scope;
      }),
    }));

    // Reset wallet realizedPnl/fees counters for matching mode(s) without altering user cash or spot holdings
    const curProf = profileRef.current;
    const targetModes: Mode[] = scope === 'ALL' ? ['PAPER', 'DEMO', 'LIVE'] : [scope];
    const nextWallets: Partial<Record<Mode, WalletAccount>> = { ...(curProf.wallets || {}) };
    for (const m of targetModes) {
      const existingW = nextWallets[m];
      if (existingW) {
        nextWallets[m] = {
          ...existingW,
          realizedPnl: 0,
          totalFeesPaid: 0,
          initialDeposit: roundDec(existingW.totalCash, 8),
          ledger: existingW.ledger.filter(
            (entry) => entry.type !== 'REALIZED_PNL' && entry.type !== 'BUY_FEE' && entry.type !== 'SELL_FEE'
          ),
          updatedAt: nowIso,
        };
      }
    }

    const curFutAvail = curProf.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
    const curFutLocked = resetBots
      .filter((b) => (b.mode || 'PAPER') === 'PAPER' && b.strategy === 'FUTURES_GRID' && b.futuresPosition && b.futuresPosition.quantity > 1e-8)
      .reduce((sum, b) => sum + (b.futuresPosition?.marginUsed || 0), 0);
    const updatedProfile: UserProfile = {
      ...curProf,
      ...(scope === 'ALL' || scope === 'PAPER'
        ? { futuresPaperInitialBalance: roundDec(curFutAvail + curFutLocked, 2) }
        : {}),
      wallets: nextWallets,
      dailyLossProtection: {
        ...curProf.dailyLossProtection,
        currentDayLosses: 0,
        consecutiveLosses: 0,
        isCircuitBreakerTripped: false,
        trippedAt: undefined,
        trippedReason: undefined,
        trippedMode: undefined,
        lastResetAtMs: nowMs,
      },
    };
    handleSaveProfile(updatedProfile);

    if (firebaseUser && approvedRef.current) {
      const tracker = tradingSyncTrackerRef.current;
      void (async () => {
        try {
          await deleteRegularTradingOrdersFromFirestore(
            firebaseUser.uid,
            removedIds,
            tracker,
            scope
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Cloud history delete failed.';
          showToast(`⚠️ Cloud order cleanup warning: ${msg}`);
        }
        await syncTradingBotsToFirestore(firebaseUser.uid, resetBots, tracker).catch(() => {});
        for (const m of targetModes) {
          const w = updatedProfile.wallets?.[m];
          if (w) {
            await syncWalletSnapshotToFirestore(firebaseUser.uid, w, tracker).catch(() => {});
          }
        }
      })();
    }

    if (initialServerPullCompletedRef.current) {
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        keepalive: true,
      });
    }

    showToast(
      scope === 'ALL'
        ? '🗑️ All trade history & old PnL cleared for a fresh start.'
        : `🗑️ Cleared ${scope} trading history & old ${scope} profit.`
    );
  };

  const handleDeleteSingleOrder = (orderId: string) => {
    const target = ordersRef.current.find((o) => o.id === orderId);
    if (!target) return;
    const uidScope = firebaseUser?.uid;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    locallyDeletedOrderIdsRef.current.add(orderId);
    storage.addDeletedOrderIds([orderId], uidScope);

    const remaining = ordersRef.current.filter((o) => o.id !== orderId);
    handleSaveOrders(remaining);

    let nextBots = botsRef.current;
    if (target.botId) {
      const targetPnl = typeof target.pnl === 'number' && Number.isFinite(target.pnl) ? target.pnl : 0;
      const isWinOrder = target.outcome === 'WIN' || targetPnl > 0;
      const isLossOrder = target.outcome === 'LOSS' || targetPnl < 0;
      nextBots = botsRef.current.map((b) => {
        if (b.id !== target.botId) return b;
        const nextPnL = roundDec(b.totalPnL - targetPnl, 2);
        const cap = Math.max(1, b.config?.investmentAmount || 1);
        return {
          ...b,
          totalPnL: nextPnL,
          pnlPercent: roundDec((nextPnL / cap) * 100, 2),
          winCount: Math.max(0, b.winCount - (isWinOrder ? 1 : 0)),
          lossCount: Math.max(0, b.lossCount - (isLossOrder ? 1 : 0)),
          tradesExecuted: Math.max(0, b.tradesExecuted - (target.status === 'FILLED' ? 1 : 0)),
          statsResetAtMs: nowMs,
          lastExecutionTimestamp: nowMs,
          lastActivityAt: nowIso,
        };
      });
      handleSaveBots(nextBots);
    }

    if (typeof target.pnl === 'number' && target.pnl !== 0) {
      const targetMode: Mode = target.mode || (target.isDemo ? 'PAPER' : 'LIVE');
      const curProf = profileRef.current;
      const existingW = curProf.wallets?.[targetMode];
      if (existingW) {
        const adjustedWallet: WalletAccount = {
          ...existingW,
          realizedPnl: roundDec(existingW.realizedPnl - target.pnl, 8),
          updatedAt: nowIso,
        };
        handleSaveProfile({
          ...curProf,
          wallets: { ...(curProf.wallets || {}), [targetMode]: adjustedWallet },
        });
      }
    }

    if (firebaseUser && approvedRef.current) {
      const tracker = tradingSyncTrackerRef.current;
      void (async () => {
        try {
          await deleteSingleTradingOrderFromFirestore(firebaseUser.uid, orderId, tracker);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to delete order from cloud.';
          showToast(`⚠️ ${msg}`);
        }
        if (target.botId) {
          await syncTradingBotsToFirestore(firebaseUser.uid, nextBots, tracker).catch(() => {});
        }
      })();
    }

    if (initialServerPullCompletedRef.current) {
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        keepalive: true,
      });
    }

    showToast(`🗑️ Deleted order ${target.symbol} from history.`);
  };

  const connectedLiveExchange =
    exchangeKeys.find((k) => hasRealExchangeCredentials(k) && !k.isTestnet) || null;
  const connectedDemoExchange =
    exchangeKeys.find((k) => hasRealExchangeCredentials(k) && k.isTestnet) || null;
  const connectedExchangeName = connectedLiveExchange ? connectedLiveExchange.name : null;
  const connectedDemoExchangeName = connectedDemoExchange ? connectedDemoExchange.name : null;

  const openExchangeSettings = () => {
    setRequestedSettingsTab('exchanges');
    setSidebarSection('settings');
    setActiveTab('settings');
  };

  const handleSelectTab = (tab: 'home' | 'bots' | 'education' | 'demo-api' | 'history' | 'settings') => {
    setIsMobileSidebarOpen(false);
    if (tab !== 'settings') {
      setRequestedSettingsTab(undefined);
    }
    setActiveTab(tab);
    if (tab === 'home') setSidebarSection('dashboard');
    else if (tab === 'bots') {
      setSidebarSection(botMarketScope === 'FUTURES' ? 'crypto-futures' : 'crypto-spot');
      setSidebarSubMode(modeRef.current);
    } else if (tab === 'education') setSidebarSection('learning');
    else if (tab === 'history') {
      setSidebarSection(historyMarketScope === 'FUTURES' ? 'crypto-futures' : 'crypto-spot');
      setSidebarSubMode('HISTORY');
    } else if (tab === 'settings') setSidebarSection('settings');
  };

  const updateExternalPlatforms = (updater: (prev: ExternalPlatformsState) => ExternalPlatformsState) => {
    setExternalPlatforms((prev) => {
      const next = updater(prev);
      saveExternalPlatformsState(next);
      return next;
    });
  };

  const handleOpenExternalTrade = (
    draft: Omit<ExternalTradeRecord, 'id' | 'openedAt' | 'status' | 'pnl'>
  ) => {
    const id = `ext_${draft.platform.toLowerCase()}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const newTrade: ExternalTradeRecord = {
      ...draft,
      id,
      status: 'OPEN',
      pnl: 0,
      openedAt: new Date().toISOString(),
    };
    updateExternalPlatforms((prev) => ({
      ...prev,
      balances: {
        ...prev.balances,
        [draft.platform]: {
          ...prev.balances[draft.platform],
          [draft.mode]: roundAmount(
            Math.max(0, (prev.balances[draft.platform][draft.mode] ?? 0) - draft.amount),
            2
          ),
        },
      },
      trades: [newTrade, ...prev.trades].slice(0, 300),
    }));
    showToast(`⚡ [${draft.platform} · ${draft.mode}] Opened ${draft.direction} ${draft.pair} ($${draft.amount})`);
  };

  const handleCloseMt5Trade = (tradeId: string, exitPrice: number) => {
    updateExternalPlatforms((prev) => {
      const target = prev.trades.find((t) => t.id === tradeId && t.status === 'OPEN');
      if (!target) return prev;
      const { settledTrade, balanceDelta } = closeMt5Trade(target, exitPrice);
      const nextBal = roundAmount((prev.balances.MT5[target.mode] ?? 0) + balanceDelta, 2);
      showToast(
        `📊 [MT5 ${target.mode}] Closed ${target.pair} (${settledTrade.pnl >= 0 ? '+' : '-'}$${Math.abs(settledTrade.pnl).toFixed(2)})`
      );
      return {
        ...prev,
        balances: {
          ...prev.balances,
          MT5: {
            ...prev.balances.MT5,
            [target.mode]: nextBal,
          },
        },
        trades: prev.trades.map((t) => (t.id === tradeId ? settledTrade : t)),
      };
    });
  };

  const handleSettleBinaryTrade = (tradeId: string, exitPrice: number) => {
    updateExternalPlatforms((prev) => {
      const target = prev.trades.find((t) => t.id === tradeId && t.status === 'OPEN');
      if (!target) return prev;
      const { settledTrade, balanceDelta } = settleBinaryTrade(target, exitPrice);
      const nextBal = roundAmount((prev.balances[target.platform][target.mode] ?? 0) + balanceDelta, 2);

      const isQuo = target.platform === 'QUOTEX';
      const platformName = isQuo ? 'Quotex' : 'Pocket Option';
      const tgMsg = formatBinarySettlementTelegramMessage({
        platform: isQuo ? 'QUOTEX' : 'POCKET_OPTION',
        mode: target.mode,
        pair: target.pair,
        direction: target.direction === 'PUT' ? 'PUT' : 'CALL',
        stake: target.amount,
        entryPrice: target.entryPrice,
        exitPrice: settledTrade.exitPrice || exitPrice,
        outcome: settledTrade.outcome || 'DRAW',
        pnl: settledTrade.pnl || 0,
        payoutPercent: target.payoutPercent ?? 88,
        language: profileRef.current?.language || 'en',
      });
      dispatchRealtimeTelegramAlert('TRADE', `${platformName} ${settledTrade.outcome} ${target.pair}`, tgMsg, `binsettle:${target.id}`);

      return {
        ...prev,
        balances: {
          ...prev.balances,
          [target.platform]: {
            ...prev.balances[target.platform],
            [target.mode]: nextBal,
          },
        },
        trades: prev.trades.map((t) => (t.id === tradeId ? settledTrade : t)),
      };
    });
  };

  const handleSidebarNavigate = (section: SidebarSectionId, subMode?: BotSubMode) => {
    setSidebarSection(section);
    if (subMode) {
      setSidebarSubMode(subMode);
    }

    if (section === 'dashboard') {
      setActiveTab('home');
      return;
    }
    if (section === 'learning') {
      setActiveTab('education');
      return;
    }
    if (section === 'settings') {
      setActiveTab('settings');
      return;
    }
    if (section === 'ai-assistant') {
      setIsCopilotOpen(true);
      return;
    }
    if (section === 'bot-maintenance') {
      const targetSub = subMode || sidebarSubMode || 'PAPER';
      setSidebarSubMode(targetSub);
      if (targetSub === 'HISTORY') {
        setActiveTab('history');
      } else {
        if (targetSub !== modeRef.current) {
          handleSelectMode(targetSub as Mode);
        }
        setBotMarketScope('ALL');
        setSidebarSection('bot-maintenance');
        setActiveTab('bots');
      }
      return;
    }
    if (section === 'crypto-futures' || section === 'crypto-spot') {
      const scope = section === 'crypto-futures' ? 'FUTURES' : 'SPOT';
      const targetSub = subMode || sidebarSubMode || 'PAPER';
      setSidebarSubMode(targetSub);
      if (targetSub === 'HISTORY') {
        setHistoryMarketScope(scope);
        setActiveTab('history');
      } else {
        if (targetSub !== modeRef.current) {
          handleSelectMode(targetSub);
        }
        setBotMarketScope(scope);
        setActiveTab('bots');
      }
      return;
    }
    if (section === 'mt5' || section === 'quotex' || section === 'pocket-option') {
      const targetSub = subMode || sidebarSubMode || 'PAPER';
      setSidebarSubMode(targetSub);
      if (targetSub !== 'HISTORY' && targetSub !== modeRef.current) {
        handleSelectMode(targetSub);
      }
    }
  };

  // getBalanceForMode defined above handleSaveProfile; helper retained for safe non-negative balance adjustments

  const handleSelectMode = (newMode: Mode) => {
    modeRef.current = newMode;
    setMode(newMode);
    storage.saveMode(newMode);
    if (
      (sidebarSection === 'crypto-futures' ||
        sidebarSection === 'crypto-spot' ||
        sidebarSection === 'mt5' ||
        sidebarSection === 'quotex' ||
        sidebarSection === 'pocket-option') &&
      sidebarSubMode !== 'HISTORY'
    ) {
      setSidebarSubMode(newMode);
    }
    if (newMode === 'DEMO') {
      const hasDemoKey =
        Boolean(findExchangeKeyForExecution(exchangeKeysRef.current, 'DEMO', 'SPOT')) ||
        Boolean(findExchangeKeyForExecution(exchangeKeysRef.current, 'DEMO', 'FUTURES'));
      showToast(
        hasDemoKey
          ? '🟣 Switched to DEMO Mode · Testnet Exchange Execution Active'
          : '🟣 Switched to DEMO Mode · Connect a Demo/Testnet API Key in Settings to trade'
      );
    } else if (newMode === 'LIVE') {
      const hasLiveKey =
        Boolean(findExchangeKeyForExecution(exchangeKeysRef.current, 'LIVE', 'SPOT')) ||
        Boolean(findExchangeKeyForExecution(exchangeKeysRef.current, 'LIVE', 'FUTURES'));
      showToast(
        hasLiveKey
          ? '🟠 Switched to REAL (LIVE) Mode · Real-Money Exchange Orders Active'
          : '🟠 Switched to REAL (LIVE) Mode · Connect a Mainnet API Key in Settings before trading'
      );
    } else {
      showToast('🟢 Switched to Paper Trade · Simulated Spot & Futures Mode Active');
    }
  };

  // Handle Quick Trade Execution across PAPER (simulated) and DEMO / LIVE (signed Binance/Bybit API)
  const handleExecuteTrade = async (tradeData: {
    symbol: string;
    side: 'BUY' | 'SELL';
    type: any;
    price: number;
    amount: number;
    total: number;
  }) => {
    const currentProfile = profileRef.current;
    if (currentProfile.panicKillSwitchActive) {
      showToast('🚨 Emergency Panic Switch is active! Reset Panic Switch in Profile to place orders.');
      return;
    }

    const activeMode = modeRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';
    const baseAsset = (tradeData.symbol.split('/')[0] || 'BTC').toUpperCase();
    const orderId =
      'ord_' +
      Date.now().toString(36) +
      '_' +
      Math.random().toString(36).substring(2, 6);
    const modeWallet = ensureModeWallet(currentProfile, activeMode);
    const isLimitOrder = tradeData.type === 'LIMIT' || tradeData.type === 'TAKE_PROFIT';

    if (isRealExchange) {
      const spotKey = findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, 'SPOT');
      if (!spotKey) {
        showToast(
          `🔒 [${activeMode} SPOT] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Mainnet'} Exchange API Key & Secret in Settings first.`
        );
        return;
      }

      try {
        const exchRes = await submitRealExchangeOrder(spotKey, {
          symbol: tradeData.symbol,
          side: tradeData.side,
          type: isLimitOrder ? 'LIMIT' : 'MARKET',
          marketType: 'SPOT',
          quantity: tradeData.amount,
          price: tradeData.price,
        });

        const actualPx = exchRes.executedPrice > 0 ? exchRes.executedPrice : tradeData.price;
        const actualQty = exchRes.executedQty > 0 ? exchRes.executedQty : tradeData.amount;
        const actualTotal = roundDec(actualPx * actualQty, 2);
        const actualFee = roundDec(exchRes.fee || 0, 8);
        const orderStatus: Order['status'] = exchRes.status === 'OPEN' ? 'OPEN' : 'FILLED';
        const prevSellHolding = modeWallet.holdings[baseAsset];
        const avgSellCost = prevSellHolding?.averageCostBasis ?? prevSellHolding?.averageCost ?? 0;
        const realizedSellPnl =
          tradeData.side === 'SELL' && orderStatus === 'FILLED' && avgSellCost > 0
            ? roundDec((actualPx - avgSellCost) * actualQty - actualFee, 2)
            : undefined;
        const sellOutcome =
          realizedSellPnl !== undefined
            ? realizedSellPnl > 0
              ? 'WIN'
              : 'LOSS'
            : tradeData.side === 'BUY'
            ? 'ENTRY'
            : undefined;

        const newOrder: Order = {
          id: orderId,
          symbol: tradeData.symbol,
          side: tradeData.side,
          type: tradeData.type,
          price: actualPx,
          amount: actualQty,
          total: actualTotal,
          fee: actualFee,
          status: orderStatus,
          timestamp: new Date().toISOString(),
          isDemo: activeMode !== 'LIVE',
          mode: activeMode,
          exchangeOrderId: exchRes.exchangeOrderId,
          executionVenue: exchRes.executionVenue,
          outcome: sellOutcome,
          pnl: realizedSellPnl,
          reason: `Quick Trade ${tradeData.side} · ${exchRes.executionVenue} #${exchRes.exchangeOrderId}`,
        };

        const nextOrders = [newOrder, ...ordersRef.current.filter((o) => o.id !== newOrder.id)];
        handleSaveOrders(nextOrders);

        let workingWallet = modeWallet;
        if (orderStatus === 'FILLED') {
          const deltaUsdt = tradeData.side === 'BUY' ? -(actualTotal + actualFee) : actualTotal - actualFee;
          const nextAvail = Math.max(0, roundDec(workingWallet.availableUsdt + deltaUsdt, 2));
          const prevHolding = workingWallet.holdings[baseAsset];
          const nextHoldings = { ...workingWallet.holdings };
          if (tradeData.side === 'BUY') {
            const prevFree = prevHolding?.freeQuantity ?? prevHolding?.available ?? 0;
            const prevLocked = prevHolding?.lockedQuantity ?? prevHolding?.reserved ?? 0;
            const prevTotalQty = prevFree + prevLocked;
            const prevCost = (prevHolding?.averageCostBasis ?? prevHolding?.averageCost ?? actualPx) * prevTotalQty;
            const newFree = roundDec(prevFree + actualQty, 8);
            const newTotal = roundDec(newFree + prevLocked, 8);
            const avgCost = newTotal > 0 ? roundDec((prevCost + actualTotal) / newTotal, 6) : actualPx;
            nextHoldings[baseAsset] = {
              asset: baseAsset,
              freeQuantity: newFree,
              lockedQuantity: prevLocked,
              totalQuantity: newTotal,
              available: newFree,
              reserved: prevLocked,
              averageCostBasis: avgCost,
              averageCost: avgCost,
              updatedAt: new Date().toISOString(),
            };
          } else if (prevHolding) {
            const prevFree = prevHolding.freeQuantity ?? prevHolding.available ?? 0;
            const prevLocked = prevHolding.lockedQuantity ?? prevHolding.reserved ?? 0;
            const remFree = Math.max(0, roundDec(prevFree - actualQty, 8));
            const remTotal = roundDec(remFree + prevLocked, 8);
            if (remTotal <= 1e-8) {
              delete nextHoldings[baseAsset];
            } else {
              nextHoldings[baseAsset] = {
                ...prevHolding,
                freeQuantity: remFree,
                lockedQuantity: prevLocked,
                totalQuantity: remTotal,
                available: remFree,
                reserved: prevLocked,
                updatedAt: new Date().toISOString(),
              };
            }
          }
          workingWallet = {
            ...workingWallet,
            availableUsdt: nextAvail,
            totalCash: roundDec(nextAvail + (workingWallet.reservedUsdt || 0), 2),
            holdings: nextHoldings,
            updatedAt: new Date().toISOString(),
          };

          const latestProf = profileRef.current;
          handleSaveProfile({
            ...latestProf,
            demoBalance: activeMode === 'DEMO' ? nextAvail : latestProf.demoBalance,
            liveBalance: activeMode === 'LIVE' ? nextAvail : latestProf.liveBalance,
            wallets: {
              ...(latestProf.wallets || {}),
              [activeMode]: workingWallet,
            },
            spotHoldings: {
              ...(latestProf.spotHoldings || {}),
              [activeMode]: workingWallet.holdings,
            },
          });

          dispatchRealtimeTelegramAlert(
            'TRADE',
            `Quick ${tradeData.side} ${tradeData.symbol}`,
            formatTradeTelegramMessage({
              order: newOrder,
              mode: activeMode,
              language: latestProf.language || 'en',
            }),
            `order:${newOrder.id}`
          );
        }

        // Refresh true exchange USDT balance in background after confirmed exchange execution
        void fetchRealExchangeAccount(spotKey)
          .then((summary) => {
            const syncedAvail = roundDec(summary.usdtFree, 2);
            if (!Number.isFinite(syncedAvail) || syncedAvail < 0) return;
            const latestProf = profileRef.current;
            const curW = ensureModeWallet(latestProf, activeMode);
            const syncedW: WalletAccount = {
              ...curW,
              availableUsdt: syncedAvail,
              totalCash: roundDec(syncedAvail + (curW.reservedUsdt || 0), 2),
              updatedAt: new Date().toISOString(),
            };
            handleSaveProfile({
              ...latestProf,
              demoBalance: activeMode === 'DEMO' ? syncedAvail : latestProf.demoBalance,
              liveBalance: activeMode === 'LIVE' ? syncedAvail : latestProf.liveBalance,
              wallets: {
                ...(latestProf.wallets || {}),
                [activeMode]: syncedW,
              },
            });
          })
          .catch(() => {});

        showToast(
          `🌐 [${exchRes.executionVenue}] ${tradeData.side} ${actualQty} ${tradeData.symbol} @ $${actualPx.toFixed(2)} (#${exchRes.exchangeOrderId})`
        );
      } catch (err: any) {
        showToast(`🛑 [${activeMode} ORDER REJECTED] ${err?.message || 'Exchange rejected order'}`);
      }
      return;
    }

    if (tradeData.side === 'SELL') {
      const validation = validateSpotSellOrder({
        holdings: modeWallet.holdings,
        baseAsset,
        sellQty: tradeData.amount,
      });
      if (!validation.valid) {
        showToast(`🛑 ${validation.reason}`);
        return;
      }
    }

    // PAPER mode: Fetch genuine Binance Spot order book and simulate realistic market/limit execution
    const depthRes = await fetchLiveSpotOrderBookResult(tradeData.symbol, 20);
    if (depthRes.status !== 'LIVE') {
      showToast(
        `🛑 Reliable Binance Spot order book unavailable for ${tradeData.symbol} (${depthRes.reason || 'Stale or unreachable'}). Paper order rejected.`
      );
      return;
    }
    const liveBook = depthRes.data;
    orderBooksBySymbolRef.current.set(tradeData.symbol, liveBook);

    let workingWallet = modeWallet;
    const requestedOrder: SpotOrderRequest = {
      id: orderId,
      symbol: tradeData.symbol,
      side: tradeData.side,
      type: tradeData.type,
      requestedQuantity: tradeData.amount,
      filledQuantity: 0,
      remainingQuantity: tradeData.amount,
      requestedPrice: isLimitOrder ? tradeData.price : undefined,
      status: 'OPEN',
      timestamp: new Date().toISOString(),
      isDemo: true,
      mode: activeMode,
      fromReserved: false,
    };

    const execResult = executeSpotOrderAgainstBook({
      order: requestedOrder,
      orderBook: liveBook,
      wallet: workingWallet,
    });

    if (!execResult.ok && !execResult.unfilled) {
      showToast(`🛑 ${execResult.reason || 'Spot order rejected.'}`);
      return;
    }

    workingWallet = execResult.wallet;

    // If a manual LIMIT order did not fill against current top-of-book, reserve cash/asset as an OPEN limit order
    if (execResult.unfilled) {
      if (tradeData.side === 'BUY') {
        const resBuy = reserveBuyOrderCash(workingWallet, {
          orderId,
          symbol: tradeData.symbol,
          principal: roundDec(tradeData.price * tradeData.amount, 8),
          requestedPrice: tradeData.price,
          remainingQuantity: tradeData.amount,
        });
        if (!resBuy.ok) {
          showToast(`🛑 ${resBuy.reason || 'Insufficient USDT balance to place BUY Limit order.'}`);
          return;
        }
        workingWallet = resBuy.wallet;
      } else {
        const resSell = reserveSellOrderAsset(workingWallet, {
          orderId,
          symbol: tradeData.symbol,
          quantity: tradeData.amount,
        });
        if (!resSell.ok) {
          showToast(`🛑 ${resSell.reason || `Insufficient ${baseAsset} Spot balance to place SELL Limit order.`}`);
          return;
        }
        workingWallet = resSell.wallet;
      }
    }

    const newOrder: Order = execResult.order;
    const nextOrders = [newOrder, ...ordersRef.current.filter((o) => o.id !== newOrder.id)];
    handleSaveOrders(nextOrders);

    // Sync active mode available cash, wallet ledger, & Spot holdings cleanly
    const nextAvailableCash = roundDec(workingWallet.availableUsdt, 2);
    handleSaveProfile({
      ...currentProfile,
      paperBalance: nextAvailableCash,
      wallets: {
        ...(currentProfile.wallets || {}),
        [activeMode]: workingWallet,
      },
      spotHoldings: {
        ...(currentProfile.spotHoldings || {}),
        [activeMode]: workingWallet.holdings,
      },
    });

    if (execResult.unfilled) {
      showToast(
        `📋 [OPEN LIMIT ORDER] ${tradeData.side} ${tradeData.amount} ${tradeData.symbol} @ $${tradeData.price} queued`
      );
    } else {
      const fillLabel = execResult.partial ? 'PARTIAL FILL' : 'FILLED';
      showToast(
        `⚡ [${activeMode} ${fillLabel}] ${tradeData.side} ${execResult.filledThisStep} ${tradeData.symbol} @ VWAP $${execResult.averageFillPrice.toFixed(2)} (Spread ${execResult.spreadPercent.toFixed(3)}%)`
      );
      dispatchRealtimeTelegramAlert(
        'TRADE',
        `Quick ${tradeData.side} ${tradeData.symbol}`,
        formatTradeTelegramMessage({
          order: newOrder,
          mode: activeMode,
          language: currentProfile.language || 'en',
        }),
        `order:${newOrder.id}`
      );
    }
  };

  // Bot creation: Spot (1x) + Isolated Futures (2x-10x) across PAPER, DEMO (Testnet), and LIVE (Mainnet)
  const handleCreateBot = (botPartial: Partial<BotModel>) => {
    const strategy = botPartial.strategy || 'GRID';
    const activeMode: Mode = botPartial.mode || modeRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';
    const reqMarket: 'SPOT' | 'FUTURES' = strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';

    const exchangeKey = isRealExchange
      ? findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, reqMarket)
      : null;

    if (isRealExchange && !exchangeKey) {
      showToast(
        `🔒 [${activeMode} ${reqMarket}] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} ${reqMarket} API Key & Secret in Settings first.`
      );
      return;
    }

    const pairSymbol = botPartial.pair || 'BTC/USDT';
    const ticker = tickers.find(t => t.symbol === pairSymbol) || tickers[0];
    const initialPrice = ticker ? ticker.price : 70000;
    const baseAsset = (ticker?.baseAsset || pairSymbol.split('/')[0] || 'BTC').toUpperCase();

    const latestProtection = reconcileDailyLossCircuitBreaker({
      bots: [],
      protection: profileRef.current.dailyLossProtection,
      orders: ordersRef.current,
      fallbackMode: activeMode,
      timeZone: profileRef.current.timezone || getActiveTimeZone(),
      profile: profileRef.current,
    }).protection;
    const maxLimit = Math.max(1, latestProtection.maxLossesPerDay || 3);
    const blockedByCircuitBreaker = isModeBlockedByDailyLimit(activeMode);

    if (strategy === 'FUTURES_GRID') {
      const safeFutConfig = enforceFuturesConfigSafety(botPartial.config || { investmentAmount: 300 });
      const availFutures = isRealExchange
        ? getBalanceForMode(profileRef.current, activeMode)
        : (profileRef.current.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
      if (availFutures < 50) {
        showToast(
          isRealExchange
            ? `⚠️ Insufficient ${activeMode} Futures Margin ($${availFutures.toFixed(2)}). Top up or sync Exchange Futures USDT (min $50).`
            : `⚠️ Insufficient Futures Paper Margin ($${availFutures.toFixed(2)}). Top up Virtual Futures USDT (min $50).`
        );
        return;
      }

      const modeBadge = activeMode === 'PAPER' ? 'Paper' : activeMode;
      const createFutIso = toUtcIso(botPartial.createdTime) ?? new Date().toISOString();
      const fullFuturesBot: BotModel = {
        id: 'bot_fut_' + Math.random().toString(36).substring(2, 8),
        name: botPartial.name || `${baseAsset} ${safeFutConfig.leverage}x ${modeBadge} Futures`,
        pair: pairSymbol,
        strategy: 'FUTURES_GRID',
        mode: activeMode,
        status: blockedByCircuitBreaker ? 'PAUSED' : 'RUNNING',
        pausedBy: blockedByCircuitBreaker ? 'CIRCUIT_BREAKER' : undefined,
        pauseReason: blockedByCircuitBreaker
          ? latestProtection.trippedReason || `Daily loss limit reached (${latestProtection.currentDayLosses}/${maxLimit} losses)`
          : undefined,
        pausedMode: blockedByCircuitBreaker ? activeMode : undefined,
        createdTime: createFutIso,
        startedAt: blockedByCircuitBreaker ? undefined : (toUtcIso(botPartial.startedAt) ?? createFutIso),
        lastActivityAt: toUtcIso(botPartial.lastActivityAt) ?? createFutIso,
        totalPnL: 0,
        pnlPercent: 0,
        winCount: 0,
        lossCount: 0,
        tradesExecuted: 0,
        activeOrdersCount: 0,
        maxOpenPositions: 1,
        openPosition: null,
        futuresPosition: null,
        processedSignalKeys: [],
        copiedFrom: botPartial.copiedFrom,
        config: safeFutConfig,
        logs: botPartial.logs && botPartial.logs.length > 0 ? botPartial.logs : [
          {
            id: `log_fut_init_${Date.now()}`,
            timestamp: createFutIso,
            level: 'INFO',
            message: isRealExchange && exchangeKey
              ? `🌐 Initialized ${activeMode} Futures Bot (${exchangeKey.exchangeId.toUpperCase()} ${exchangeKey.isTestnet ? 'TESTNET' : 'MAINNET'} · ${safeFutConfig.leverage}x ISOLATED · ${safeFutConfig.futuresSide || 'AUTO'} · SL -${safeFutConfig.stopLossPercent}%) with $${safeFutConfig.investmentAmount} margin.`
              : `🔥 Initialized Paper Futures Bot (${safeFutConfig.leverage}x ISOLATED · ${safeFutConfig.futuresSide || 'AUTO'} · SL -${safeFutConfig.stopLossPercent}%) with $${safeFutConfig.investmentAmount} margin.`,
          },
        ],
      };

      const updatedBots = [fullFuturesBot, ...botsRef.current];
      handleSaveBots(updatedBots);
      if (blockedByCircuitBreaker) {
        showToast(`🛑 "${fullFuturesBot.name}" created as PAUSED — Circuit Breaker active.`);
      } else {
        showToast(`🔥 ${modeBadge} Futures Bot "${fullFuturesBot.name}" Launched (${safeFutConfig.leverage}x ISOLATED)!`);
        void refreshChartAnalysisForRunningBots([pairSymbol]).then(() => {
          runBotExecutionCycle();
        });
      }
      return;
    }

    const spotCheck = checkSpotOnlyExecutionEligibility({
      strategy,
      config: botPartial.config || { investmentAmount: 5000 },
    });
    if (!spotCheck.allowed) {
      showToast(`🔒 ${spotCheck.reason || 'Futures leverage disabled for Spot strategy.'}`);
      return;
    }

    const createSpotIso = toUtcIso(botPartial.createdTime) ?? new Date().toISOString();
    const tempBot: BotModel = {
      id: 'bot_' + Math.random().toString(36).substring(2, 7),
      name: botPartial.name || 'Auto Strategy Bot',
      pair: pairSymbol,
      strategy,
      mode: activeMode,
      status: blockedByCircuitBreaker ? 'PAUSED' : 'RUNNING',
      pausedBy: blockedByCircuitBreaker ? 'CIRCUIT_BREAKER' : undefined,
      pauseReason: blockedByCircuitBreaker
        ? latestProtection.trippedReason || `Daily loss limit reached (${latestProtection.currentDayLosses}/${maxLimit} losses)`
        : undefined,
      pausedMode: blockedByCircuitBreaker ? activeMode : undefined,
      createdTime: createSpotIso,
      startedAt: blockedByCircuitBreaker ? undefined : (toUtcIso(botPartial.startedAt) ?? createSpotIso),
      lastActivityAt: toUtcIso(botPartial.lastActivityAt) ?? createSpotIso,
      totalPnL: 0,
      pnlPercent: 0,
      winCount: 0,
      lossCount: 0,
      tradesExecuted: 0,
      activeOrdersCount: 0,
      maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
      openPosition: null,
      processedSignalKeys: [],
      copiedFrom: botPartial.copiedFrom,
      config: {
        ...(botPartial.config || { investmentAmount: 5000, gridCount: 4 }),
        leverage: undefined,
        marginType: undefined,
        futuresSide: undefined,
      },
      logs: botPartial.logs || []
    };

    let workingWallet = ensureModeWallet(profileRef.current, activeMode);
    const heldAssetQty = getAvailableAssetQty(workingWallet.holdings, baseAsset);
    const heldCostBasis =
      workingWallet.holdings[baseAsset]?.averageCostBasis ??
      workingWallet.holdings[baseAsset]?.averageCost ??
      0;

    // Only GRID strategy generates initial Grid BUY (and backed SELL if held) orders when not blocked by Circuit Breaker
    const rawInitialGrid = !blockedByCircuitBreaker && strategy === 'GRID'
      ? generateInitialGridOrders(tempBot, initialPrice, baseAsset, heldAssetQty, heldCostBasis)
      : [];

    // Reserve USDT for OPEN BUY LIMIT orders & base asset for OPEN SELL orders
    const reservedGridOrders = [];
    for (const gridOrd of rawInitialGrid) {
      if (gridOrd.status !== 'OPEN') {
        reservedGridOrders.push(gridOrd);
        continue;
      }
      if (gridOrd.side === 'BUY') {
        const resBuy = reserveBuyOrderCash(workingWallet, {
          orderId: gridOrd.id,
          botId: tempBot.id,
          symbol: pairSymbol,
          principal: gridOrd.total,
          bot: tempBot,
        });
        if (resBuy.ok) {
          workingWallet = resBuy.wallet;
          reservedGridOrders.push(gridOrd);
        }
      } else {
        const resSell = reserveSellOrderAsset(workingWallet, {
          orderId: gridOrd.id,
          botId: tempBot.id,
          symbol: pairSymbol,
          quantity: gridOrd.amount,
        });
        if (resSell.ok) {
          workingWallet = resSell.wallet;
          reservedGridOrders.push(gridOrd);
        }
      }
    }

    const fullBot: BotModel = {
      ...tempBot,
      activeGridOrders: reservedGridOrders,
      activeOrdersCount: reservedGridOrders.filter(o => o.status === 'OPEN').length,
    };

    const updatedBots = [fullBot, ...botsRef.current];
    handleSaveBots(updatedBots);

    const curProf = profileRef.current;
    const nextAvail = roundDec(workingWallet.availableUsdt, 2);
    handleSaveProfile({
      ...curProf,
      paperBalance: activeMode === 'PAPER' ? nextAvail : curProf.paperBalance,
      demoBalance: activeMode === 'DEMO' ? nextAvail : curProf.demoBalance,
      liveBalance: activeMode === 'LIVE' ? nextAvail : curProf.liveBalance,
      wallets: {
        ...(curProf.wallets || {}),
        [activeMode]: workingWallet,
      },
      spotHoldings: {
        ...(curProf.spotHoldings || {}),
        [activeMode]: workingWallet.holdings,
      },
    });
    if (blockedByCircuitBreaker) {
      showToast(`🛑 "${fullBot.name}" created as PAUSED — ${activeMode} Daily Loss Circuit Breaker (${latestProtection.currentDayLosses}/${maxLimit}) is active. Reset or Resume Circuit Breaker to trade.`);
    } else {
      showToast(`🤖 Strategy Bot "${fullBot.name}" Launched in ${activeMode} Mode!`);
      void refreshChartAnalysisForRunningBots([pairSymbol]).then(() => {
        runBotExecutionCycle();
      });
    }
  };

  const handleLaunchCopiedBot = (
    botPartial: Partial<BotModel>,
    sourceStrategy?: SharedBotStrategy
  ) => {
    handleCreateBot(botPartial);
    if (
      sourceStrategy &&
      firebaseUser?.emailVerified &&
      userAccount?.accountStatus === 'APPROVED' &&
      sourceStrategy.sourceKind === 'COMMUNITY'
    ) {
      void incrementSharedStrategyCopyCountInFirestore(sourceStrategy);
    }
  };

  const handlePublishBotToCopyHub = async (strategy: SharedBotStrategy) => {
    await publishSharedStrategyToFirestore(strategy);
    showToast(`🌐 "${strategy.title}" published to Copy Trading Hub!`);
  };

  const handleUnpublishSharedStrategy = async (shareId: string) => {
    await unpublishSharedStrategyFromFirestore(shareId);
    showToast('🗑️ Strategy removed from Copy Trading Hub.');
  };

  // Batch Auto-Spot Pair Deployment: registers new Binance pairs, creates Spot bots safely, and triggers immediate trading
  const handleDeployAutoSpotBatch = (params: {
    selectedCandidates: AutoSpotCandidate[];
    capitalPerBot: number;
    strategyPreference: AutoSpotPilotConfig['strategyPreference'];
    targetMode?: Mode;
  }) => {
    const activeMode: Mode = params.targetMode || modeRef.current;
    const currentProfile = profileRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';

    if (isRealExchange && !findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, 'SPOT')) {
      showToast(
        `🔒 [${activeMode} AUTO-SPOT] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Spot API Key & Secret in Settings first.`
      );
      return;
    }

    if (currentProfile.panicKillSwitchActive) {
      showToast('🚨 Emergency Panic Switch is active! Reset Panic Switch before launching auto bots.');
      return;
    }

    if (isModeBlockedByDailyLimit(activeMode)) {
      showToast(`🛑 ${activeMode} Daily Loss Circuit Breaker is tripped — reset or resume before auto-creating Spot bots.`);
      return;
    }

    const normProtForPanic = normalizeDailyLossProtection(
      currentProfile.dailyLossProtection,
      new Date(),
      currentProfile.timezone || getActiveTimeZone()
    );
    const panicCheck = assessMarketPanicState({
      tickers: tickersRef.current,
      news: newsRef.current,
      currentDayLosses: normProtForPanic.currentDayLosses,
      maxLossesPerDay: Math.max(1, normProtForPanic.maxLossesPerDay || 3),
      config: normalizeEmotionalFilterConfig(currentProfile.emotionalFilter),
      language: currentProfile.language || 'en',
    });
    if (panicCheck.shouldBlockNewEntries) {
      showToast(`🧠 [PANIC GUARD ${panicCheck.panicScore}/100] Auto-Spot creation blocked during ${panicCheck.level} crash conditions.`);
      return;
    }

    let workingWallet = ensureModeWallet(currentProfile, activeMode);
    const deployment = selectAutoSpotDeploymentBatch({
      candidates: params.selectedCandidates,
      existingBots: botsRef.current,
      mode: activeMode,
      availableUsdt: workingWallet.availableUsdt,
      desiredCount: params.selectedCandidates.length,
      capitalPerBot: params.capitalPerBot,
      strategyPreference: params.strategyPreference,
    });

    if (deployment.botDrafts.length === 0) {
      if (deployment.skippedReason) {
        showToast(`⚠️ ${deployment.skippedReason}`);
      }
      return;
    }

    // 1. Register any new scanned Binance pairs into active tickers feed
    let nextTickers = [...tickersRef.current];
    let tickerAdded = false;
    for (const tk of deployment.tickersToRegister) {
      if (!nextTickers.some((existing) => existing.symbol === tk.symbol)) {
        nextTickers = [...nextTickers, tk];
        storage.addTicker(tk);
        tickerAdded = true;
      }
    }
    if (tickerAdded) {
      tickersRef.current = nextTickers;
      setTickers(nextTickers);
    }

    // 2. Materialize and reserve capital for each new Spot bot cleanly
    const createdBots: BotModel[] = [];
    for (const draft of deployment.botDrafts) {
      const pairSymbol = draft.pair || 'BTC/USDT';
      const ticker = nextTickers.find((t) => t.symbol === pairSymbol) || nextTickers[0];
      const initialPrice = ticker ? ticker.price : 70000;
      const baseAsset = (ticker?.baseAsset || pairSymbol.split('/')[0] || 'BTC').toUpperCase();
      const strategy = draft.strategy || 'REAL_SMART_CONFLUENCE';

      const batchIso = toUtcIso(draft.createdTime) ?? new Date().toISOString();
      const tempBot: BotModel = {
        id: 'bot_auto_' + Math.random().toString(36).substring(2, 8),
        name: draft.name || `Auto ${baseAsset} Spot`,
        pair: pairSymbol,
        strategy,
        mode: activeMode,
        status: 'RUNNING',
        createdTime: batchIso,
        startedAt: toUtcIso(draft.startedAt) ?? batchIso,
        lastActivityAt: toUtcIso(draft.lastActivityAt) ?? batchIso,
        totalPnL: 0,
        pnlPercent: 0,
        winCount: 0,
        lossCount: 0,
        tradesExecuted: 0,
        activeOrdersCount: 0,
        maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
        openPosition: null,
        processedSignalKeys: [],
        config: {
          ...(draft.config || { investmentAmount: params.capitalPerBot, gridCount: 8 }),
          leverage: undefined,
          marginType: undefined,
        },
        logs: draft.logs || [],
      };

      const heldAssetQty = getAvailableAssetQty(workingWallet.holdings, baseAsset);
      const heldCostBasis =
        workingWallet.holdings[baseAsset]?.averageCostBasis ??
        workingWallet.holdings[baseAsset]?.averageCost ??
        0;
      const rawInitialGrid =
        strategy === 'GRID'
          ? generateInitialGridOrders(tempBot, initialPrice, baseAsset, heldAssetQty, heldCostBasis)
          : [];

      const reservedGridOrders = [];
      for (const gridOrd of rawInitialGrid) {
        if (gridOrd.status !== 'OPEN') {
          reservedGridOrders.push(gridOrd);
          continue;
        }
        if (gridOrd.side === 'BUY') {
          const resBuy = reserveBuyOrderCash(workingWallet, {
            orderId: gridOrd.id,
            botId: tempBot.id,
            symbol: pairSymbol,
            principal: gridOrd.total,
            bot: tempBot,
          });
          if (resBuy.ok) {
            workingWallet = resBuy.wallet;
            reservedGridOrders.push(gridOrd);
          }
        } else {
          const resSell = reserveSellOrderAsset(workingWallet, {
            orderId: gridOrd.id,
            botId: tempBot.id,
            symbol: pairSymbol,
            quantity: gridOrd.amount,
          });
          if (resSell.ok) {
            workingWallet = resSell.wallet;
            reservedGridOrders.push(gridOrd);
          }
        }
      }

      createdBots.push({
        ...tempBot,
        activeGridOrders: reservedGridOrders,
        activeOrdersCount: reservedGridOrders.filter((o) => o.status === 'OPEN').length,
      });
    }

    const updatedBots = [...createdBots, ...botsRef.current];
    handleSaveBots(updatedBots);

    const nextAvail = roundDec(workingWallet.availableUsdt, 2);
    handleSaveProfile({
      ...currentProfile,
      paperBalance: activeMode === 'PAPER' ? nextAvail : currentProfile.paperBalance,
      demoBalance: activeMode === 'DEMO' ? nextAvail : currentProfile.demoBalance,
      liveBalance: activeMode === 'LIVE' ? nextAvail : currentProfile.liveBalance,
      wallets: {
        ...(currentProfile.wallets || {}),
        [activeMode]: workingWallet,
      },
      spotHoldings: {
        ...(currentProfile.spotHoldings || {}),
        [activeMode]: workingWallet.holdings,
      },
    });

    const pairLabels = createdBots.map((b) => b.pair).join(', ');
    showToast(`⚡ [AUTO SPOT] Launched ${createdBots.length} Spot Bot(s) on ${pairLabels} in ${activeMode} mode!`);

    void refreshChartAnalysisForRunningBots(createdBots.map((b) => b.pair)).then(() => {
      runBotExecutionCycle(nextTickers);
    });
  };

  // Core 3,700+ Coin Binance Spot Uptrend Scanner & Auto-Bot Pilot Executor
  const runAutoSpotScanAndDeploy = async (forceImmediate: boolean = false) => {
    if (autoSpotInFlightRef.current) return;
    const curProfile = profileRef.current;
    const curPilot = curProfile.autoSpotPilot || {
      enabled: false,
      maxConcurrentBots: 3,
      capitalPerBot: 500,
      strategyPreference: 'AUTO' as const,
    };
    if (!forceImmediate && !curPilot.enabled) return;
    if (!approvedRef.current || !autoTradeRef.current || curProfile.panicKillSwitchActive) {
      if (forceImmediate) {
        showToast('⚠️ Resume Auto-Trade Engine & clear Panic Switch before auto-scanning.');
      }
      return;
    }

    const activeMode = modeRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';
    if (isRealExchange && !findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, 'SPOT')) {
      if (forceImmediate) {
        showToast(
          `🔒 [${activeMode} AUTO-SPOT] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Spot API Key in Settings first.`
        );
      }
      return;
    }

    const normProt = normalizeDailyLossProtection(
      curProfile.dailyLossProtection,
      new Date(),
      curProfile.timezone || getActiveTimeZone()
    );
    const maxProtLimit = Math.max(1, normProt.maxLossesPerDay || 3);
    if (isModeBlockedByDailyLimit(activeMode)) {
      return;
    }

    const spotScanPanic = assessMarketPanicState({
      tickers: tickersRef.current,
      news: newsRef.current,
      currentDayLosses: normProt.currentDayLosses,
      maxLossesPerDay: maxProtLimit,
      config: normalizeEmotionalFilterConfig(curProfile.emotionalFilter),
      language: curProfile.language || 'en',
    });
    if (spotScanPanic.shouldBlockNewEntries) {
      if (forceImmediate) {
        showToast(
          `🧠 [PANIC GUARD ${spotScanPanic.panicScore}/100] Market crash/panic (${spotScanPanic.level}) — Auto-Spot creation paused until market stabilizes.`
        );
      }
      return;
    }

    // Count Auto-Pilot bots separately so seeded/manual bots never block fresh 3700+ coin uptrend scanning
    const runningAutoSpotCount = botsRef.current.filter(
      (b) =>
        (b.mode || 'PAPER') === activeMode &&
        b.status === 'RUNNING' &&
        b.strategy !== 'FUTURES_GRID' &&
        (b.id.startsWith('bot_auto_') || b.name.startsWith('Auto '))
    ).length;

    const cap = Math.max(1, Math.min(8, curPilot.maxConcurrentBots || 3));
    if (!forceImmediate && runningAutoSpotCount >= cap) return;

    const lastLaunch = curPilot.lastAutoLaunchAt || 0;
    if (!forceImmediate && runningAutoSpotCount > 0 && Date.now() - lastLaunch < 25000) return;

    const modeWallet = ensureModeWallet(curProfile, activeMode);
    if (modeWallet.availableUsdt < 50) {
      if (forceImmediate) {
        showToast(`⚠️ Insufficient ${activeMode} USDT ($${modeWallet.availableUsdt.toFixed(2)}) — minimum $50 needed.`);
      }
      return;
    }

    const configuredCap = Math.max(50, curPilot.capitalPerBot || 500);
    const remainingSlots = forceImmediate
      ? Math.max(1, cap - runningAutoSpotCount)
      : Math.max(1, cap - runningAutoSpotCount);
    const batchDesired = runningAutoSpotCount === 0 ? cap : remainingSlots;
    const perBotCapital =
      modeWallet.availableUsdt >= configuredCap * batchDesired
        ? configuredCap
        : Math.max(50, Math.floor(modeWallet.availableUsdt / batchDesired));
    if (modeWallet.availableUsdt < perBotCapital) return;

    autoSpotInFlightRef.current = true;
    try {
      const scan = await fetchAutoSpotOpportunities({
        fallbackTickers: tickersRef.current,
        limit: 24,
        strategyPreference: curPilot.strategyPreference,
      });
      setAutoScanStats({
        scannedPairs: scan.scannedPairs,
        uptrendCount: scan.uptrendCount,
        lastScanTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      });

      const latestProf = profileRef.current;
      const latestPilot = latestProf.autoSpotPilot || curPilot;
      if (
        (!forceImmediate && !latestPilot.enabled) ||
        !approvedRef.current ||
        !autoTradeRef.current ||
        latestProf.panicKillSwitchActive ||
        modeRef.current !== activeMode ||
        isModeBlockedByDailyLimit(activeMode)
      ) {
        return;
      }

      const latestAvailUsdt = ensureModeWallet(latestProf, activeMode).availableUsdt;
      const batch = selectAutoSpotDeploymentBatch({
        candidates: scan.candidates,
        existingBots: botsRef.current,
        mode: activeMode,
        availableUsdt: latestAvailUsdt,
        desiredCount: batchDesired,
        capitalPerBot: perBotCapital,
        strategyPreference: latestPilot.strategyPreference,
      });
      if (batch.selected.length > 0) {
        profileRef.current = {
          ...profileRef.current,
          autoSpotPilot: {
            ...latestPilot,
            lastAutoLaunchAt: Date.now(),
          },
        };
        handleDeployAutoSpotBatch({
          selectedCandidates: batch.selected,
          capitalPerBot: perBotCapital,
          strategyPreference: latestPilot.strategyPreference,
          targetMode: activeMode,
        });
      } else if (forceImmediate && batch.skippedReason) {
        showToast(`ℹ️ ${batch.skippedReason}`);
      }
    } finally {
      autoSpotInFlightRef.current = false;
    }
  };

  // Continuous Auto-Spot Pilot: automatically scans 3700+ Binance Spot pairs and launches uptrend Spot bots
  useEffect(() => {
    const pilot = profile.autoSpotPilot;
    if (!pilot?.enabled || !isAutoTradeEnabled) return;

    const initialTimer = setTimeout(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void runAutoSpotScanAndDeploy(false);
      }
    }, 600);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runAutoSpotScanAndDeploy(false);
    }, 20000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [
    profile.autoSpotPilot?.enabled,
    profile.autoSpotPilot?.maxConcurrentBots,
    profile.autoSpotPilot?.capitalPerBot,
    profile.autoSpotPilot?.strategyPreference,
    isAutoTradeEnabled,
    mode,
    exchangeKeys,
    isAccountApproved,
  ]);

  // Auto-Futures Pilot deployment (Isolated Margin 2x-10x across PAPER, DEMO Testnet, and LIVE Mainnet)
  const handleDeployAutoFuturesBatch = (params: {
    selectedCandidates: AutoFuturesCandidate[];
    capitalPerBot: number;
    leverage: number;
    marginType: 'ISOLATED' | 'CROSS';
    sidePreference: AutoFuturesPilotConfig['sidePreference'];
    targetMode?: Mode;
  }) => {
    const activeMode: Mode = params.targetMode || modeRef.current;
    const currentProfile = profileRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';

    if (isRealExchange && !findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, 'FUTURES')) {
      showToast(
        `🔒 [${activeMode} AUTO-FUTURES] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Futures API Key & Secret in Settings first.`
      );
      return;
    }
    if (currentProfile.panicKillSwitchActive) {
      showToast('🚨 Emergency Panic Switch is active! Reset Panic Switch before launching Futures bots.');
      return;
    }

    const latestProtection = normalizeDailyLossProtection(
      currentProfile.dailyLossProtection,
      new Date(),
      currentProfile.timezone || getActiveTimeZone()
    );
    const maxLimit = Math.max(1, latestProtection.maxLossesPerDay || 3);
    if (isModeBlockedByDailyLimit(activeMode)) {
      showToast(`🛑 Daily Loss Circuit Breaker is tripped — reset or resume before launching ${activeMode} Futures bots.`);
      return;
    }

    const futuresBatchPanic = assessMarketPanicState({
      tickers: tickersRef.current,
      news: newsRef.current,
      currentDayLosses: latestProtection.currentDayLosses,
      maxLossesPerDay: maxLimit,
      config: normalizeEmotionalFilterConfig(currentProfile.emotionalFilter),
      language: currentProfile.language || 'en',
    });
    if (futuresBatchPanic.shouldBlockNewEntries) {
      showToast(
        `🧠 [PANIC GUARD ${futuresBatchPanic.panicScore}/100] Auto-Futures launch blocked during ${futuresBatchPanic.level} market crash.`
      );
      return;
    }

    const availFuturesMargin = isRealExchange
      ? getBalanceForMode(currentProfile, activeMode)
      : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
    const deployment = selectAutoFuturesDeploymentBatch({
      candidates: params.selectedCandidates,
      existingBots: botsRef.current,
      mode: activeMode,
      availableUsdt: availFuturesMargin,
      desiredCount: params.selectedCandidates.length,
      capitalPerBot: params.capitalPerBot,
      leverage: Math.max(1, Math.min(10, Math.round(params.leverage || 3))),
      marginType: params.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
      sidePreference: params.sidePreference,
      enforceSpotOnlyScope: false,
    });

    if (deployment.botDrafts.length === 0) {
      if (deployment.skippedReason) {
        showToast(`⚠️ ${deployment.skippedReason}`);
      }
      return;
    }

    let nextTickers = [...tickersRef.current];
    let tickerAdded = false;
    for (const tk of deployment.tickersToRegister) {
      if (!nextTickers.some((existing) => existing.symbol === tk.symbol)) {
        nextTickers = [...nextTickers, tk];
        storage.addTicker(tk);
        tickerAdded = true;
      }
    }
    if (tickerAdded) {
      tickersRef.current = nextTickers;
      setTickers(nextTickers);
    }

    const activeFutPairsNow = new Set(
      botsRef.current
        .filter((b) => (b.mode || 'PAPER') === activeMode && b.status === 'RUNNING' && b.strategy === 'FUTURES_GRID')
        .map((b) => String(b.pair || '').trim().toUpperCase())
    );
    const createdFuturesBots: BotModel[] = [];
    deployment.botDrafts.forEach((draft, idx) => {
      const normPair = String(draft.pair || 'BTC/USDT').trim().toUpperCase();
      if (activeFutPairsNow.has(normPair)) return;
      activeFutPairsNow.add(normPair);
      const safeCfg = enforceFuturesConfigSafety(draft.config || { investmentAmount: params.capitalPerBot });
      const futBatchIso = toUtcIso(draft.createdTime) ?? new Date().toISOString();
      createdFuturesBots.push({
        id: 'bot_autofut_' + Math.random().toString(36).substring(2, 8) + '_' + idx,
        name: draft.name || `Auto ${draft.pair?.split('/')[0] || 'BTC'} ${safeCfg.leverage}x Futures`,
        pair: draft.pair || 'BTC/USDT',
        strategy: 'FUTURES_GRID',
        mode: activeMode,
        status: 'RUNNING',
        createdTime: futBatchIso,
        startedAt: toUtcIso(draft.startedAt) ?? futBatchIso,
        lastActivityAt: toUtcIso(draft.lastActivityAt) ?? futBatchIso,
        totalPnL: 0,
        pnlPercent: 0,
        winCount: 0,
        lossCount: 0,
        tradesExecuted: 0,
        activeOrdersCount: 0,
        maxOpenPositions: 1,
        openPosition: null,
        futuresPosition: null,
        processedSignalKeys: [],
        config: safeCfg,
        logs: draft.logs || [],
      });
    });

    if (createdFuturesBots.length === 0) {
      showToast(`⚠️ Selected Futures pairs already have active running bots in ${activeMode} mode.`);
      return;
    }

    handleSaveBots([...createdFuturesBots, ...botsRef.current]);
    const pairLabels = createdFuturesBots.map((b) => `${b.pair} (${b.config.leverage}x ${b.config.futuresSide || 'AUTO'})`).join(', ');
    const deployedMarginLabel = params.marginType === 'CROSS' ? 'Cross' : 'Isolated';
    showToast(`🔥 [${activeMode} FUTURES] Launched ${createdFuturesBots.length} ${deployedMarginLabel} Bot(s): ${pairLabels}`);

    void refreshChartAnalysisForRunningBots(createdFuturesBots.map((b) => b.pair)).then(() => {
      runBotExecutionCycle(nextTickers);
    });
  };

  const runAutoFuturesScanAndDeploy = async (forceImmediate: boolean = false) => {
    if (autoFuturesInFlightRef.current) return;
    const curProfile = profileRef.current;
    const curPilot = curProfile.autoFuturesPilot || {
      enabled: false,
      maxConcurrentBots: 2,
      capitalPerBot: 300,
      leverage: 3,
      marginType: 'ISOLATED' as const,
      sidePreference: 'AUTO' as const,
    };
    const activeMode = modeRef.current;
    const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';
    const check = canLaunchAutoFuturesPilot({
      spotOnlyMode: false,
      mode: activeMode,
      allowRealExchangeModes: true,
      autoFuturesPilot: forceImmediate ? { ...curPilot, enabled: true } : curPilot,
    });
    if (!check.allowed) {
      if (forceImmediate && check.reason) {
        showToast(`🔒 ${check.reason}`);
      }
      return;
    }
    if (isRealExchange && !findExchangeKeyForExecution(exchangeKeysRef.current, activeMode, 'FUTURES')) {
      if (forceImmediate) {
        showToast(
          `🔒 [${activeMode} AUTO-FUTURES] Connect a ${activeMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Futures API Key in Settings first.`
        );
      }
      return;
    }
    if (!approvedRef.current || !autoTradeRef.current || curProfile.panicKillSwitchActive) {
      if (forceImmediate) {
        showToast('⚠️ Resume Auto-Trade Engine & clear Panic Switch before scanning Futures.');
      }
      return;
    }

    const normFutProt = normalizeDailyLossProtection(
      curProfile.dailyLossProtection,
      new Date(),
      curProfile.timezone || getActiveTimeZone()
    );
    const maxFutLimit = Math.max(1, normFutProt.maxLossesPerDay || 3);
    if (isModeBlockedByDailyLimit(activeMode)) {
      if (forceImmediate) {
        showToast(`🛑 ${activeMode} Daily Loss Circuit Breaker is active — reset before scanning Futures.`);
      }
      return;
    }

    const futuresScanPanic = assessMarketPanicState({
      tickers: tickersRef.current,
      news: newsRef.current,
      currentDayLosses: normFutProt.currentDayLosses,
      maxLossesPerDay: maxFutLimit,
      config: normalizeEmotionalFilterConfig(curProfile.emotionalFilter),
      language: curProfile.language || 'en',
    });
    if (futuresScanPanic.shouldBlockNewEntries) {
      if (forceImmediate) {
        showToast(
          `🧠 [PANIC GUARD ${futuresScanPanic.panicScore}/100] Market crash/panic (${futuresScanPanic.level}) — Auto-Futures creation paused until market stabilizes.`
        );
      }
      return;
    }

    const availFutures = isRealExchange
      ? getBalanceForMode(curProfile, activeMode)
      : (curProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
    if (availFutures < 50) {
      if (forceImmediate) {
        showToast(
          isRealExchange
            ? `⚠️ Insufficient ${activeMode} Futures Margin ($${availFutures.toFixed(2)}) — min $50 USDT needed.`
            : `⚠️ Insufficient Futures Paper Margin ($${availFutures.toFixed(2)}) — min $50 Virtual USDT needed.`
        );
      }
      return;
    }

    const runningAutoFutCount = botsRef.current.filter(
      (b) =>
        (b.mode || 'PAPER') === activeMode &&
        b.status === 'RUNNING' &&
        b.strategy === 'FUTURES_GRID' &&
        (b.id.startsWith('bot_autofut_') || b.name.startsWith('Auto '))
    ).length;

    const cap = Math.max(1, Math.min(6, curPilot.maxConcurrentBots || 2));
    if (!forceImmediate && runningAutoFutCount >= cap) return;

    const lastLaunch = curPilot.lastAutoLaunchAt || 0;
    if (!forceImmediate && runningAutoFutCount > 0 && Date.now() - lastLaunch < 30000) return;

    autoFuturesInFlightRef.current = true;
    try {
      const scan = await fetchAutoFuturesOpportunities({
        fallbackTickers: tickersRef.current,
        limit: 16,
        sidePreference: curPilot.sidePreference,
        leverage: curPilot.leverage || 3,
      });
      setAutoFuturesScanStats({
        scannedContracts: scan.scannedContracts,
        uptrendCount: scan.uptrendCount,
        lastScanTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      });

      const latestProf = profileRef.current;
      const latestPilot = latestProf.autoFuturesPilot || curPilot;
      if (
        (!forceImmediate && !latestPilot.enabled) ||
        !approvedRef.current ||
        !autoTradeRef.current ||
        latestProf.panicKillSwitchActive ||
        modeRef.current !== activeMode ||
        isModeBlockedByDailyLimit(activeMode)
      ) {
        return;
      }

      const latestAvailFutures = isRealExchange
        ? getBalanceForMode(latestProf, activeMode)
        : (latestProf.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
      const desiredSlots = Math.max(1, cap - runningAutoFutCount);
      const resolvedPilotMarginType: 'ISOLATED' | 'CROSS' =
        latestPilot.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';
      const batch = selectAutoFuturesDeploymentBatch({
        candidates: scan.candidates,
        existingBots: botsRef.current,
        mode: activeMode,
        availableUsdt: latestAvailFutures,
        desiredCount: desiredSlots,
        capitalPerBot: latestPilot.capitalPerBot || 300,
        leverage: latestPilot.leverage || 3,
        marginType: resolvedPilotMarginType,
        sidePreference: latestPilot.sidePreference,
        enforceSpotOnlyScope: false,
      });

      if (batch.selected.length > 0) {
        profileRef.current = {
          ...profileRef.current,
          autoFuturesPilot: {
            ...latestPilot,
            marginType: resolvedPilotMarginType,
            lastAutoLaunchAt: Date.now(),
          },
        };
        handleDeployAutoFuturesBatch({
          selectedCandidates: batch.selected,
          capitalPerBot: latestPilot.capitalPerBot || 300,
          leverage: latestPilot.leverage || 3,
          marginType: resolvedPilotMarginType,
          sidePreference: latestPilot.sidePreference,
          targetMode: activeMode,
        });
      } else if (forceImmediate && batch.skippedReason) {
        showToast(`ℹ️ ${batch.skippedReason}`);
      }
    } finally {
      autoFuturesInFlightRef.current = false;
    }
  };

  // Continuous Auto-Futures Pilot (PAPER Virtual + DEMO Testnet + LIVE Mainnet; Isolated Margin)
  useEffect(() => {
    const pilot = profile.autoFuturesPilot;
    if (!pilot?.enabled || !isAutoTradeEnabled) return;
    const initialTimer = setTimeout(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void runAutoFuturesScanAndDeploy(false);
      }
    }, 1500);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runAutoFuturesScanAndDeploy(false);
    }, 25000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [
    profile.autoFuturesPilot?.enabled,
    profile.autoFuturesPilot?.maxConcurrentBots,
    profile.autoFuturesPilot?.capitalPerBot,
    profile.autoFuturesPilot?.leverage,
    profile.autoFuturesPilot?.sidePreference,
    isAutoTradeEnabled,
    mode,
    exchangeKeys,
    isAccountApproved,
  ]);

  // Manual Bot Order Cancellation (releases any reserved USDT for BUY or reserved asset for SELL)
  const handleCancelBotOrder = (botId: string, orderId: string) => {
    let canceledOrderRecord: Order | null = null;
    let releasedMode: Mode | null = null;
    let releasedSide: 'BUY' | 'SELL' | null = null;
    let releasedSymbol: string = 'BTC/USDT';
    let releasedQty = 0;

    const updated = botsRef.current.map((b) => {
      if (b.id === botId) {
        const target = (b.activeGridOrders || []).find(o => o.id === orderId);
        const modified = manuallyCancelBotOrder(b, orderId);
        if (target) {
          const botMode: Mode = b.mode || modeRef.current;
          if (target.status === 'OPEN' || target.status === 'PARTIALLY_FILLED') {
            releasedMode = botMode;
            releasedSide = target.side;
            releasedSymbol = b.pair;
            releasedQty =
              typeof target.remainingQuantity === 'number' && Number.isFinite(target.remainingQuantity)
                ? Math.max(0, target.remainingQuantity)
                : Math.max(0, (target.requestedQuantity ?? target.amount) - (target.filledQuantity ?? 0));
          }
          canceledOrderRecord = {
            id: `ord_can_${orderId}_${Date.now()}`,
            botId: b.id,
            symbol: b.pair,
            side: target.side,
            type: 'LIMIT',
            price: target.price,
            amount: target.amount,
            total: target.total,
            fee: 0,
            status: 'CANCELED',
            timestamp: new Date().toISOString(),
            isDemo: botMode !== 'LIVE',
            mode: botMode,
            outcome: 'CANCELED',
            reason: 'Manually canceled by trader',
          };
        }
        return modified;
      }
      return b;
    });
    handleSaveBots(updated);
    if (releasedMode && releasedSide) {
      const curProf = profileRef.current;
      let modeWallet = ensureModeWallet(curProf, releasedMode);
      if (releasedSide === 'BUY') {
        const rel = cancelBuyOrderReservation(modeWallet, {
          orderId,
          reason: 'Manually canceled by trader',
        });
        if (rel.ok) modeWallet = rel.wallet;
      } else if (releasedQty > 0) {
        const rel = cancelSellOrderReservation(modeWallet, {
          orderId,
          botId,
          symbol: releasedSymbol,
          quantity: releasedQty,
          reason: 'Manually canceled by trader',
        });
        if (rel.ok) modeWallet = rel.wallet;
      }
      const nextAvail = roundDec(modeWallet.availableUsdt, 2);
      handleSaveProfile({
        ...curProf,
        paperBalance: releasedMode === 'PAPER' ? nextAvail : curProf.paperBalance,
        demoBalance: releasedMode === 'DEMO' ? nextAvail : curProf.demoBalance,
        liveBalance: releasedMode === 'LIVE' ? nextAvail : curProf.liveBalance,
        wallets: {
          ...(curProf.wallets || {}),
          [releasedMode]: modeWallet,
        },
        spotHoldings: {
          ...(curProf.spotHoldings || {}),
          [releasedMode]: modeWallet.holdings,
        },
      });
    }
    if (canceledOrderRecord) {
      const next = [canceledOrderRecord, ...ordersRef.current.filter((o) => o.id !== canceledOrderRecord!.id)];
      handleSaveOrders(next);
    }
    showToast('⚪ Order canceled and reserved funds released.');
  };

  // Force Market Tick & Trade Check
  const handleTriggerBotExecutionTick = () => {
    runBotExecutionCycle(tickersRef.current);
    showToast('⚡ Live market tick evaluated across all running strategy bots');
  };

  // Helper: checks if a trading mode is currently locked by Daily or Consecutive Loss Circuit Breaker
  const isModeBlockedByDailyLimit = (targetMode: Mode): boolean => {
    const protection = reconcileDailyLossCircuitBreaker({
      bots: [],
      protection: profileRef.current.dailyLossProtection,
      orders: ordersRef.current,
      fallbackMode: targetMode,
      timeZone: profileRef.current.timezone || getActiveTimeZone(),
      profile: profileRef.current,
    }).protection;
    const modeMatchesTrip = !protection.trippedMode || protection.trippedMode === targetMode;
    if (protection.isCircuitBreakerTripped && modeMatchesTrip) return true;
    if (protection.enabled) {
      const maxLimit = Math.max(1, protection.maxLossesPerDay || 3);
      if ((protection.currentDayLosses || 0) >= maxLimit) return true;
    }
    const maxConsec = Math.max(1, protection.consecutiveLossLimit || 3);
    if (protection.autoPauseBots !== false && (protection.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };

  // Bot status toggle (enforces Daily Loss Circuit Breaker lock when trying to resume)
  const handleToggleBotStatus = (botId: string) => {
    const targetBot = botsRef.current.find((b) => b.id === botId);
    if (targetBot && targetBot.status !== 'RUNNING') {
      const botMode: Mode = targetBot.mode || 'PAPER';
      if (isModeBlockedByDailyLimit(botMode)) {
        const prot = normalizeDailyLossProtection(
          profileRef.current.dailyLossProtection,
          new Date(),
          profileRef.current.timezone || getActiveTimeZone()
        );
        const detail =
          prot.trippedReason || `${prot.currentDayLosses}/${prot.maxLossesPerDay} daily losses`;
        showToast(
          `🛑 Cannot resume "${targetBot.name}" — ${botMode} Daily Loss Circuit Breaker (${detail}) is active. Use "Resume All Bots" or "Reset Count" in Circuit Breaker first.`
        );
        return;
      }
    }
    const updated: BotModel[] = botsRef.current.map((b) =>
      b.id === botId ? toggleBotManualPause(b) : b
    );
    handleSaveBots(updated);
    const afterToggle = updated.find((b) => b.id === botId);
    if (targetBot?.status === 'RUNNING' && afterToggle?.status === 'PAUSED') {
      dispatchRealtimeTelegramAlert(
        'BOT_STOPPED',
        `Paused: ${targetBot.name}`,
        formatBotStoppedTelegramMessage({
          trigger: 'MANUAL_PAUSE',
          mode: targetBot.mode || 'PAPER',
          botName: targetBot.name,
          pair: targetBot.pair,
          reason: 'Manually paused from Bot Dashboard',
          language: profileRef.current?.language || 'en',
        })
      );
    }
  };

  const releaseDeletedBotsReservations = (
    removedBots: BotModel[],
    remainingBots: BotModel[] = botsRef.current
  ) => {
    if (removedBots.length === 0) return;
    const curProf = profileRef.current;
    const touchedModes = new Set<Mode>();
    const walletsByMode: Partial<Record<Mode, WalletAccount>> = {};
    const removedBotIdSet = new Set(removedBots.map((b) => b.id));
    let releasedFuturesMargin = 0;
    const generatedSellOrders: Order[] = [];

    for (const bot of removedBots) {
      const bMode: Mode = bot.mode || 'PAPER';
      if (bot.strategy === 'FUTURES_GRID' && bMode === 'PAPER' && bot.futuresPosition?.marginUsed) {
        releasedFuturesMargin = roundDec(releasedFuturesMargin + bot.futuresPosition.marginUsed, 2);
      }
      let w = walletsByMode[bMode] || ensureModeWallet(curProf, bMode, remainingBots, ordersRef.current);
      for (const ord of bot.activeGridOrders || []) {
        if (ord.status !== 'OPEN' && ord.status !== 'PARTIALLY_FILLED') continue;
        if (ord.side === 'BUY') {
          const res = cancelBuyOrderReservation(w, {
            orderId: ord.id,
            reason: `Released cash reservation upon deleting bot "${bot.name}"`,
          });
          if (res.ok && res.entriesAdded.length > 0) {
            w = res.wallet;
            touchedModes.add(bMode);
          }
        } else if (ord.side === 'SELL') {
          const remSell = Math.max(0, ord.remainingQuantity ?? ord.amount);
          const res = cancelSellOrderReservation(w, {
            orderId: ord.id,
            botId: bot.id,
            symbol: bot.pair,
            quantity: remSell,
            reason: `Released asset reservation upon deleting bot "${bot.name}"`,
          });
          if (res.ok && res.entriesAdded.length > 0) {
            w = res.wallet;
            touchedModes.add(bMode);
          }
        }
      }
      walletsByMode[bMode] = w;
    }

    for (const bMode of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
      const hasRemovedInMode = removedBots.some((b) => (b.mode || 'PAPER') === bMode);
      if (!hasRemovedInMode && !walletsByMode[bMode]) continue;
      let w = walletsByMode[bMode] || ensureModeWallet(curProf, bMode, remainingBots, ordersRef.current);
      const orphanRes = reconcileOrphanedWalletLocks(w, remainingBots, {
        deletedBotIds: removedBotIdSet,
        releaseAllUnbackedReservations: true,
      });
      if (orphanRes.changed) {
        w = orphanRes.wallet;
        touchedModes.add(bMode);
      }

      // Close open Spot holdings of deleted PAPER bots (including GRID & orphaned bot holdings when all Spot bots are removed) back to USDT unless another remaining bot uses that asset
      if (bMode === 'PAPER') {
        const remainingPaperSpotBots = remainingBots.filter(
          (rb) => rb.strategy !== 'FUTURES_GRID' && (rb.mode || 'PAPER') === 'PAPER'
        );
        const remainingSpotAssets = new Set<string>();
        for (const rb of remainingPaperSpotBots) {
          const openAsset = (rb.openPosition?.baseAsset || '').toUpperCase();
          const pairAsset = (rb.pair.split('/')[0] || '').toUpperCase();
          if (openAsset) remainingSpotAssets.add(openAsset);
          if (pairAsset) remainingSpotAssets.add(pairAsset);
        }

        const capByAsset: Record<string, number> = {};
        const uncappedAssets = new Set<string>();

        for (const bot of removedBots) {
          if (bot.strategy === 'FUTURES_GRID' || (bot.mode || 'PAPER') !== 'PAPER') continue;
          const asset = (bot.openPosition?.baseAsset || bot.pair.split('/')[0] || '').toUpperCase();
          if (!asset || remainingSpotAssets.has(asset)) continue;
          const qty = Number(bot.openPosition?.quantity || 0);
          if (bot.strategy === 'GRID' || qty <= 0) {
            uncappedAssets.add(asset);
          } else if (!uncappedAssets.has(asset)) {
            capByAsset[asset] = roundDec((capByAsset[asset] || 0) + qty, 8);
          }
        }

        if (remainingPaperSpotBots.length === 0) {
          for (const assetKey of Object.keys(w.holdings || {})) {
            const asset = assetKey.toUpperCase();
            if (!asset || remainingSpotAssets.has(asset)) continue;
            const hasManualQuickTradeBuy = (w.ledger || []).some(
              (entry) => entry.asset?.toUpperCase() === asset && entry.type === 'BUY_FILL' && !entry.botId
            );
            if (!hasManualQuickTradeBuy) {
              uncappedAssets.add(asset);
            }
          }
        }

        const filteredCapByAsset: Record<string, number> = {};
        for (const [asset, qty] of Object.entries(capByAsset)) {
          if (!uncappedAssets.has(asset) && qty > 0) {
            filteredCapByAsset[asset] = qty;
          }
        }
        const targetAssets = Array.from(
          new Set([...Object.keys(filteredCapByAsset), ...Array.from(uncappedAssets)])
        );

        if (targetAssets.length > 0) {
          const now = new Date();
          const liq = liquidateSpotHoldingsToUsdt(w, {
            tickers: tickersRef.current,
            targetAssets,
            ...(Object.keys(filteredCapByAsset).length > 0
              ? { maxQuantityByAsset: filteredCapByAsset }
              : {}),
            now,
          });
          if (liq.changed) {
            w = liq.wallet;
            touchedModes.add('PAPER');
            for (const sold of liq.soldAssets) {
              generatedSellOrders.push({
                id: `ord_del_sell_${sold.asset}_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
                botId: 'MANUAL_RELEASE',
                symbol: sold.symbol,
                side: 'SELL',
                type: 'MARKET',
                price: sold.price,
                amount: sold.quantity,
                total: roundDec(sold.price * sold.quantity, 2),
                fee: sold.feeUsdt,
                status: 'FILLED',
                timestamp: now.toISOString(),
                isDemo: true,
                mode: 'PAPER',
                outcome: sold.realizedPnl >= 0 ? 'WIN' : 'LOSS',
                pnl: sold.realizedPnl,
                reason: 'Auto-closed Spot holding back to USDT on bot deletion',
              });
            }
          }
        }
      }

      walletsByMode[bMode] = w;
    }

    if (generatedSellOrders.length > 0) {
      handleSaveOrders([...generatedSellOrders, ...ordersRef.current]);
    }

    if (touchedModes.size > 0 || releasedFuturesMargin > 0) {
      const nextWallets = { ...(curProf.wallets || {}), ...walletsByMode };
      const nextHoldings = { ...(curProf.spotHoldings || {}) };
      for (const m of touchedModes) {
        if (walletsByMode[m]) {
          nextHoldings[m] = walletsByMode[m]!.holdings;
        }
      }
      const prevFuturesBal = curProf.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
      handleSaveProfile({
        ...curProf,
        paperBalance: touchedModes.has('PAPER') && walletsByMode.PAPER ? roundDec(walletsByMode.PAPER.availableUsdt, 2) : curProf.paperBalance,
        futuresPaperBalance: releasedFuturesMargin > 0 ? roundDec(prevFuturesBal + releasedFuturesMargin, 2) : curProf.futuresPaperBalance,
        demoBalance: touchedModes.has('DEMO') && walletsByMode.DEMO ? roundDec(walletsByMode.DEMO.availableUsdt, 2) : curProf.demoBalance,
        liveBalance: touchedModes.has('LIVE') && walletsByMode.LIVE ? roundDec(walletsByMode.LIVE.availableUsdt, 2) : curProf.liveBalance,
        wallets: nextWallets,
        spotHoldings: nextHoldings,
      });
    }
  };

  const handleReleaseIdleSpotToUsdt = (targetAssets?: string[], targetMode: Mode = modeRef.current) => {
    const curProf = profileRef.current;
    const modeBots = botsRef.current.filter(
      (b) => b.strategy !== 'FUTURES_GRID' && (b.mode || 'PAPER') === targetMode
    );
    const runningSpotAssets = new Set(
      modeBots
        .filter((b) => b.status === 'RUNNING')
        .map((b) => (b.openPosition?.baseAsset || b.pair.split('/')[0] || '').toUpperCase())
        .filter(Boolean)
    );

    if (targetAssets && targetAssets.length > 0) {
      const blocked = targetAssets.filter((a) => runningSpotAssets.has(a.toUpperCase()));
      if (blocked.length > 0) {
        showToast(`⚠️ Pause the running ${blocked.join(', ')} bot first before selling its holding.`);
        return;
      }
    }

    let workingWallet = ensureModeWallet(curProf, targetMode, botsRef.current, ordersRef.current);
    const orphanRes = reconcileOrphanedWalletLocks(workingWallet, botsRef.current, {
      releaseAllUnbackedReservations: !targetAssets || targetAssets.length === 0,
    });
    workingWallet = orphanRes.wallet;

    const allHeldAssets = Object.keys(workingWallet.holdings || {});
    const assetsToLiquidate =
      targetAssets && targetAssets.length > 0
        ? targetAssets.map((a) => a.toUpperCase())
        : allHeldAssets.filter((a) => !runningSpotAssets.has(a.toUpperCase()));

    const now = new Date();
    const liqRes =
      assetsToLiquidate.length > 0
        ? liquidateSpotHoldingsToUsdt(workingWallet, {
            tickers: tickersRef.current,
            targetAssets: assetsToLiquidate,
            now,
          })
        : { wallet: workingWallet, soldAssets: [], totalProceedsUsdt: 0, changed: false };
    workingWallet = liqRes.wallet;

    if (!orphanRes.changed && !liqRes.changed) {
      showToast('ℹ️ No idle Spot holdings or orphaned reservations to release.');
      return;
    }

    const soldAssetSet = new Set(liqRes.soldAssets.map((s) => s.asset.toUpperCase()));
    if (soldAssetSet.size > 0) {
      const updatedBots = botsRef.current.map((b) => {
        if (
          b.strategy === 'FUTURES_GRID' ||
          (b.mode || 'PAPER') !== targetMode ||
          b.status === 'RUNNING'
        ) {
          return b;
        }
        const bAsset = (b.openPosition?.baseAsset || b.pair.split('/')[0] || '').toUpperCase();
        if (!bAsset || !soldAssetSet.has(bAsset)) return b;
        const cancelTime = now.toISOString();
        return {
          ...b,
          openPosition: null,
          activeOrdersCount: 0,
          activeGridOrders: (b.activeGridOrders || []).map((ord) =>
            ord.status === 'OPEN' || ord.status === 'PARTIALLY_FILLED'
              ? { ...ord, status: 'CANCELED' as const, canceledAt: cancelTime }
              : ord
          ),
          lastActivityAt: cancelTime,
          logs: [
            {
              id: `l_rel_${now.getTime()}`,
              timestamp: cancelTime,
              level: 'INFO' as const,
              message: `💰 Idle ${bAsset} holding released back to ${targetMode} Available USDT`,
            },
            ...b.logs,
          ].slice(0, 50),
        };
      });
      handleSaveBots(updatedBots);
    }

    if (liqRes.soldAssets.length > 0) {
      const newOrders: Order[] = liqRes.soldAssets.map((sold, idx) => ({
        id: `ord_idle_rel_${sold.asset}_${now.getTime()}_${idx}`,
        botId: 'MANUAL_RELEASE',
        symbol: sold.symbol,
        side: 'SELL',
        type: 'MARKET',
        price: sold.price,
        amount: sold.quantity,
        total: roundDec(sold.price * sold.quantity, 2),
        fee: sold.feeUsdt,
        status: 'FILLED',
        timestamp: now.toISOString(),
        isDemo: targetMode !== 'LIVE',
        mode: targetMode,
        outcome: sold.realizedPnl >= 0 ? 'WIN' : 'LOSS',
        pnl: sold.realizedPnl,
        reason: 'Manual Release Idle Spot Holding to Available USDT',
      }));
      handleSaveOrders([...newOrders, ...ordersRef.current]);
    }

    const nextAvail = roundDec(workingWallet.availableUsdt, 2);
    handleSaveProfile({
      ...curProf,
      paperBalance: targetMode === 'PAPER' ? nextAvail : curProf.paperBalance,
      demoBalance: targetMode === 'DEMO' ? nextAvail : curProf.demoBalance,
      liveBalance: targetMode === 'LIVE' ? nextAvail : curProf.liveBalance,
      wallets: {
        ...(curProf.wallets || {}),
        [targetMode]: workingWallet,
      },
      spotHoldings: {
        ...(curProf.spotHoldings || {}),
        [targetMode]: workingWallet.holdings,
      },
    });

    if (initialServerPullCompletedRef.current) {
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        keepalive: false,
      });
    }

    const totalReleased = roundDec(orphanRes.releasedReserveUsdt + liqRes.totalProceedsUsdt, 2);
    showToast(
      `💰 Released $${totalReleased.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT back to Spot Available ($${nextAvail.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`
    );
  };

  // Delete bot (releases any open order reservations back to available wallet/holdings)
  const handleDeleteBot = (botId: string) => {
    locallyDeletedBotIdsRef.current.add(botId);
    if (!tradingSyncTrackerRef.current.deletedBotIds) {
      tradingSyncTrackerRef.current.deletedBotIds = new Set<string>();
    }
    tradingSyncTrackerRef.current.deletedBotIds.add(botId);
    storage.addDeletedBotIds([botId], firebaseUser?.uid);
    const removed = botsRef.current.filter((b) => b.id === botId);
    const updated = botsRef.current.filter(b => b.id !== botId);
    handleSaveBots(updated);
    releaseDeletedBotsReservations(removed);
    if (firebaseUser && approvedRef.current) {
      void deleteTradingBotFromFirestore(firebaseUser.uid, botId, tradingSyncTrackerRef.current).catch(() => {});
      void deleteBotsOnServerRunner({
        botIds: [botId],
        cachedToken: cachedIdTokenRef.current,
      })
        .then((res) => {
          if (res?.success && typeof res.serverRevision === 'number') {
            knownServerRevisionRef.current = Math.max(knownServerRevisionRef.current, res.serverRevision);
          }
        })
        .finally(() => {
          if (initialServerPullCompletedRef.current) {
            void pushSnapshotToServerRunner({
              syncReason: 'USER_ACTION',
              clientVisible: typeof document === 'undefined' ? true : !document.hidden,
              keepalive: false,
            });
          }
        });
    } else if (initialServerPullCompletedRef.current) {
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        keepalive: false,
      });
    }
    showToast('Bot stopped and deleted.');
  };

  // Live update bot config (e.g., TP1/TP2/TP3, Stop-Loss, Trailing SL & Trailing Up-Grid toggles)
  const handleUpdateBotConfig = (botId: string, configPatch: Partial<BotConfig>) => {
    const updated = botsRef.current.map((b) => {
      if (b.id !== botId) return b;
      const nextCfg: BotConfig =
        b.strategy === 'FUTURES_GRID'
          ? enforceFuturesConfigSafety({ ...b.config, ...configPatch })
          : { ...b.config, ...configPatch, leverage: undefined };

      let nextFuturesPos = b.futuresPosition;
      if (b.strategy === 'FUTURES_GRID' && b.futuresPosition) {
        const pos = b.futuresPosition;
        const multiActive = isFuturesMultiTpActive(nextCfg);
        const derived = calculateFuturesTargetPrices({
          entryPrice: pos.entryPrice,
          leverage: pos.leverage,
          side: pos.side,
          takeProfitRoiPct: nextCfg.takeProfitPercent ?? 6,
          stopLossRoiPct: nextCfg.stopLossPercent ?? 3,
          tp1RoiPct: multiActive ? nextCfg.tp1Percent : undefined,
          tp2RoiPct: multiActive ? nextCfg.tp2Percent : undefined,
          tp3RoiPct: multiActive ? (nextCfg.tp3Percent ?? nextCfg.takeProfitPercent) : undefined,
        });
        nextFuturesPos = {
          ...pos,
          takeProfitPrice: derived.takeProfitPrice,
          tp1Price: derived.tp1Price,
          tp2Price: derived.tp2Price,
          tp3Price: derived.tp3Price,
          // Preserve already-moved Breakeven / TP1 Stop-Loss protection if TP1 already hit
          stopLossPrice: pos.tp1Hit ? pos.stopLossPrice : derived.stopLossPrice,
        };
      }

      const tpDesc =
        b.strategy === 'FUTURES_GRID' && isFuturesMultiTpActive(nextCfg)
          ? `TP1 +${nextCfg.tp1Percent}% / TP2 +${nextCfg.tp2Percent}% / TP3 +${nextCfg.tp3Percent}% · `
          : '';

      const cfgNowIso = new Date().toISOString();
      return {
        ...b,
        lastActivityAt: cfgNowIso,
        config: nextCfg,
        futuresPosition: nextFuturesPos,
        activeTrailingStopPrice: configPatch.trailingStopEnabled === false ? undefined : b.activeTrailingStopPrice,
        logs: [
          {
            id: `l_cfg_${Date.now()}`,
            timestamp: cfgNowIso,
            level: 'INFO' as const,
            message: `⚙️ Updated risk/grid config: ${tpDesc}SL ${(nextCfg.stopLossPercent ?? 0) <= 0 ? '0% (Spot Hold)' : `${nextCfg.stopLossPercent}%`} · Trailing SL ${nextCfg.trailingStopEnabled ? 'ON' : 'OFF'}${b.strategy === 'GRID' ? ` · Trailing Up-Grid ${nextCfg.trailingUpGridEnabled ? 'ON' : 'OFF'}` : ''}`,
          },
          ...b.logs,
        ].slice(0, 50),
      };
    });
    handleSaveBots(updated);
    showToast(
      configPatch.tp1Percent !== undefined || configPatch.multiTpEnabled !== undefined
        ? '🎯 Futures TP 1, 2, 3 & Stop-Loss targets updated.'
        : configPatch.stopLossPercent !== undefined
        ? (configPatch.stopLossPercent <= 0
            ? '🛡️ Spot Hold Mode (0% SL) enabled — bot will not sell at a loss.'
            : `🔒 Stop-Loss updated to -${configPatch.stopLossPercent}%.`)
        : '🔒 Bot trailing protection settings updated.'
    );
  };

  const handleRepairRiskRewardBots = () => {
    const { bots: repaired, repairedCount } = repairBotsRiskRewardList(botsRef.current);
    if (repairedCount === 0) {
      showToast('✅ All bots already have positive Risk:Reward settings.');
      return;
    }
    handleSaveBots(repaired);
    showToast(`⚖️ Upgraded ${repairedCount} bot(s) to positive 2:1 Risk:Reward (TP > SL) so wins outpace losses.`);
  };

  const handleOptimizeFuturesBots = () => {
    const { bots: upgraded, upgradedCount } = optimizeFuturesBotsForProfit(botsRef.current);
    if (upgradedCount === 0) {
      showToast('✅ All Futures bots are already running the 3x AUTO Profit Pro (2.5:1 R:R) tuning.');
      return;
    }
    handleSaveBots(upgraded);
    showToast(
      `🚀 Upgraded ${upgradedCount} Futures bot(s) to 3x AUTO (LONG+SHORT) · TP1 +3% / TP2 +6% / TP3 +10% · SL -4% · 0.6% Trail!`
    );
  };

  const handleOptimizeAllBots = () => {
    const futRes = optimizeFuturesBotsForProfit(botsRef.current);
    const spotRes = optimizeSpotBotsForProfit(futRes.bots);
    const totalUpgraded = futRes.upgradedCount + spotRes.upgradedCount;
    if (totalUpgraded === 0) {
      showToast('✅ All Spot & Futures bots are already optimized for positive Payoff Ratio (TP ≥ 2x SL, wider Trailing).');
      return;
    }
    handleSaveBots(spotRes.bots);
    showToast(
      `🚀 Optimized ${totalUpgraded} bot(s) (${spotRes.upgradedCount} Spot + ${futRes.upgradedCount} Futures) to eliminate tiny wins & oversized losses!`
    );
  };

  // Immediate 1-Click Quick Sell for bots with an open Spot or Futures position (supports PAPER, DEMO, LIVE)
  const handleQuickSellBot = async (botId: string) => {
    const targetBot = botsRef.current.find((b) => b.id === botId);
    if (!targetBot) return;

    const ticker = tickersRef.current.find((t) => t.symbol === targetBot.pair);
    if (!ticker || !Number.isFinite(ticker.price) || ticker.price <= 0) {
      showToast(`⚠️ Live market price unavailable for ${targetBot.pair} — cannot Quick Sell right now.`);
      return;
    }

    const botMode: Mode = targetBot.mode || 'PAPER';
    const isRealExchange = botMode === 'DEMO' || botMode === 'LIVE';
    const reqMarket: 'SPOT' | 'FUTURES' = targetBot.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
    const exchKey = isRealExchange
      ? findExchangeKeyForExecution(exchangeKeysRef.current, botMode, reqMarket)
      : null;

    if (isRealExchange && !exchKey) {
      showToast(
        `🔒 [${botMode} ${reqMarket}] Connect a ${botMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} API Key & Secret in Settings to Quick Sell.`
      );
      return;
    }
    if (isRealExchange && pendingExchangeBotIdsRef.current.has(botId)) {
      showToast(`⏳ Exchange order already in flight for "${targetBot.name}"...`);
      return;
    }

    const curProf = profileRef.current;
    const activeSpotOrFutTz = curProf.timezone || getActiveTimeZone();
    let nextProtection = normalizeDailyLossProtection(
      curProf.dailyLossProtection,
      new Date(),
      activeSpotOrFutTz
    );

    if (targetBot.strategy === 'FUTURES_GRID') {
      const availFutures = isRealExchange
        ? (ensureModeWallet(curProf, botMode).availableUsdt ?? getBalanceForMode(curProf, botMode))
        : (curProf.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
      const cleanQuickSym = targetBot.pair.replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const quickFundingPct =
        futuresFundingRatesRef.current.get(cleanQuickSym) ??
        futuresFundingRatesRef.current.get(targetBot.pair.toUpperCase());
      const futRes = executeQuickExitForFuturesBot(targetBot, ticker, {
        availableFuturesMargin: availFutures,
        fundingRatePct: quickFundingPct,
        allowRealExchangeMode: isRealExchange,
        executionVenueTag: exchKey
          ? `${exchKey.exchangeId.toUpperCase()}_FUTURES_${exchKey.isTestnet ? 'TESTNET' : 'MAINNET'}`
          : undefined,
      });
      if (!futRes.ok) {
        showToast(`⚠️ ${futRes.reason || 'Quick Sell failed.'}`);
        return;
      }

      let finalBot = futRes.updatedBot;
      let finalOrder = futRes.executedOrder;

      if (isRealExchange && exchKey && finalOrder) {
        pendingExchangeBotIdsRef.current.add(botId);
        try {
          const exchRes = await submitRealExchangeOrder(exchKey, {
            symbol: finalOrder.symbol,
            side: finalOrder.side,
            type: 'MARKET',
            marketType: 'FUTURES',
            quantity: finalOrder.amount,
            price: finalOrder.price,
            leverage: targetBot.config.leverage || 3,
            marginType: targetBot.config.marginType || 'ISOLATED',
            reduceOnly: true,
            positionSide: targetBot.futuresPosition?.side || 'LONG',
          });
          const actualPx = exchRes.executedPrice > 0 ? exchRes.executedPrice : finalOrder.price;
          const actualQty = exchRes.executedQty > 0 ? exchRes.executedQty : finalOrder.amount;
          finalOrder = {
            ...finalOrder,
            mode: botMode,
            isDemo: botMode !== 'LIVE',
            price: actualPx,
            amount: actualQty,
            total: roundDec(actualPx * actualQty, 2),
            fee: exchRes.fee > 0 ? roundDec(exchRes.fee, 8) : finalOrder.fee,
            exchangeOrderId: exchRes.exchangeOrderId,
            executionVenue: exchRes.executionVenue,
            reason: `${finalOrder.reason || 'Quick Exit'} · ${exchRes.executionVenue} #${exchRes.exchangeOrderId}`,
          };
          const qfNowIso = new Date().toISOString();
          finalBot = {
            ...finalBot,
            lastActivityAt: qfNowIso,
            logs: [
              {
                id: `l_ex_qs_${Date.now()}`,
                timestamp: qfNowIso,
                level: 'SUCCESS' as const,
                message: `🌐 [${exchRes.executionVenue}] Quick Exit filled #${exchRes.exchangeOrderId} @ $${actualPx}`,
              },
              ...finalBot.logs,
            ].slice(0, 50),
          };
        } catch (err: any) {
          showToast(`🛑 [${botMode} QUICK SELL REJECTED] ${err?.message || 'Exchange rejected order'}`);
          return;
        } finally {
          pendingExchangeBotIdsRef.current.delete(botId);
        }
      }

      const updatedBots = botsRef.current.map((b) => (b.id === botId ? finalBot : b));
      let nextOrdersList = ordersRef.current;
      if (finalOrder) {
        nextOrdersList = [
          finalOrder,
          ...ordersRef.current.filter((o) => o.id !== finalOrder!.id),
        ];
        handleSaveOrders(nextOrdersList);
      }

      const activeTz = curProf.timezone || getActiveTimeZone();
      if (futRes.occurredLoss) {
        nextProtection = recordLossOnProtection(nextProtection, 1, new Date(), activeTz).protection;
      } else if (futRes.pnlChange > 0) {
        nextProtection = recordWinOnProtection(nextProtection, new Date(), activeTz);
      }

      const reconciled = reconcileDailyLossCircuitBreaker({
        bots: updatedBots,
        protection: nextProtection,
        orders: nextOrdersList,
        fallbackMode: botMode,
        timeZone: activeTz,
        profile: curProf,
      });
      handleSaveBots(reconciled.bots);
      nextProtection = reconciled.protection;

      const nextFutMargin = roundDec(futRes.updatedFuturesMargin, 2);
      if (isRealExchange) {
        const curW = ensureModeWallet(curProf, botMode);
        const nextW: WalletAccount = {
          ...curW,
          availableUsdt: nextFutMargin,
          totalCash: roundDec(nextFutMargin + (curW.reservedUsdt || 0), 2),
          updatedAt: new Date().toISOString(),
        };
        handleSaveProfile({
          ...curProf,
          demoBalance: botMode === 'DEMO' ? nextFutMargin : curProf.demoBalance,
          liveBalance: botMode === 'LIVE' ? nextFutMargin : curProf.liveBalance,
          dailyLossProtection: nextProtection,
          wallets: {
            ...(curProf.wallets || {}),
            [botMode]: nextW,
          },
        });
      } else {
        handleSaveProfile({
          ...curProf,
          futuresPaperBalance: nextFutMargin,
          dailyLossProtection: nextProtection,
        });
      }

      const pnlText = `${futRes.pnlChange >= 0 ? '+' : ''}$${futRes.pnlChange.toFixed(2)}`;
      if (reconciled.trippedNow || reconciled.pausedCount > 0) {
        const cbReason =
          reconciled.tripReason ||
          nextProtection.trippedReason ||
          `Daily limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} losses)`;
        showToast(
          `🛑 CIRCUIT BREAKER: ${cbReason} · Exited ${targetBot.pair} (${pnlText}) & paused ${reconciled.pausedCount} running bot(s).`
        );
        dispatchRealtimeTelegramAlert(
          'BOT_STOPPED',
          `Circuit Breaker (${reconciled.pausedModes.join('/') || botMode})`,
          formatBotStoppedTelegramMessage({
            trigger: 'CIRCUIT_BREAKER',
            mode: reconciled.pausedModes[0] || botMode,
            pausedCount: reconciled.pausedCount,
            reason: cbReason,
            language: curProf.language || 'en',
          })
        );
      } else {
        showToast(`⚡ [QUICK SELL · ${botMode}] Exited ${targetBot.pair} Futures (${pnlText} USDT)`);
      }
      if (finalOrder) {
        dispatchRealtimeTelegramAlert(
          'TRADE',
          `Quick Exit ${targetBot.pair} (${pnlText})`,
          formatTradeTelegramMessage({
            order: finalOrder,
            bot: finalBot,
            mode: botMode,
            language: curProf.language || 'en',
          }),
          `order:${finalOrder.id}`
        );
      }
      return;
    }

    const modeWallet = ensureModeWallet(curProf, botMode, botsRef.current, ordersRef.current);
    const liveOrderBook = orderBooksBySymbolRef.current.get(targetBot.pair) ?? null;

    const spotRes = executeQuickSellForSpotBot(targetBot, ticker, {
      wallet: modeWallet,
      orderBook: liveOrderBook,
      timeZone: curProf.timezone || getActiveTimeZone(),
    });
    if (!spotRes.ok) {
      showToast(`⚠️ ${spotRes.reason || 'Quick Sell failed.'}`);
      return;
    }

    let finalBot = spotRes.updatedBot;
    let finalExecutedOrder = spotRes.executedOrder;

    if (isRealExchange && exchKey && finalExecutedOrder) {
      pendingExchangeBotIdsRef.current.add(botId);
      try {
        const exchRes = await submitRealExchangeOrder(exchKey, {
          symbol: finalExecutedOrder.symbol,
          side: 'SELL',
          type: 'MARKET',
          marketType: 'SPOT',
          quantity: finalExecutedOrder.amount,
          price: finalExecutedOrder.price,
        });
        const actualPx = exchRes.executedPrice > 0 ? exchRes.executedPrice : finalExecutedOrder.price;
        const actualQty = exchRes.executedQty > 0 ? exchRes.executedQty : finalExecutedOrder.amount;
        finalExecutedOrder = {
          ...finalExecutedOrder,
          mode: botMode,
          isDemo: botMode !== 'LIVE',
          price: actualPx,
          amount: actualQty,
          total: roundDec(actualPx * actualQty, 2),
          fee: exchRes.fee > 0 ? roundDec(exchRes.fee, 8) : finalExecutedOrder.fee,
          exchangeOrderId: exchRes.exchangeOrderId,
          executionVenue: exchRes.executionVenue,
          reason: `${finalExecutedOrder.reason || 'Quick Sell'} · ${exchRes.executionVenue} #${exchRes.exchangeOrderId}`,
        };
        const qsNowIso = new Date().toISOString();
        finalBot = {
          ...finalBot,
          lastActivityAt: qsNowIso,
          logs: [
            {
              id: `l_ex_qs_spot_${Date.now()}`,
              timestamp: qsNowIso,
              level: 'SUCCESS' as const,
              message: `🌐 [${exchRes.executionVenue}] Quick Sell filled #${exchRes.exchangeOrderId} @ $${actualPx}`,
            },
            ...finalBot.logs,
          ].slice(0, 50),
        };
      } catch (err: any) {
        showToast(`🛑 [${botMode} QUICK SELL REJECTED] ${err?.message || 'Exchange rejected order'}`);
        return;
      } finally {
        pendingExchangeBotIdsRef.current.delete(botId);
      }
    }

    const updatedBots = botsRef.current.map((b) => (b.id === botId ? finalBot : b));

    const newOrderRecords: Order[] = [
      ...(finalExecutedOrder ? [finalExecutedOrder] : []),
      ...spotRes.canceledOrders,
    ];
    let nextOrdersList = ordersRef.current;
    if (newOrderRecords.length > 0) {
      const seen = new Set<string>();
      nextOrdersList = [...newOrderRecords, ...ordersRef.current].filter((o) => {
        if (!o?.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
      handleSaveOrders(nextOrdersList);
    }

    const spotActiveTz = curProf.timezone || getActiveTimeZone();
    if (spotRes.occurredLoss) {
      nextProtection = recordLossOnProtection(nextProtection, 1, new Date(), spotActiveTz).protection;
    } else if (spotRes.realizedPnl > 0) {
      nextProtection = recordWinOnProtection(nextProtection, new Date(), spotActiveTz);
    }

    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: updatedBots,
      protection: nextProtection,
      orders: nextOrdersList,
      fallbackMode: botMode,
      timeZone: spotActiveTz,
      profile: curProf,
    });
    handleSaveBots(reconciled.bots);
    nextProtection = reconciled.protection;

    const nextAvail = roundDec(spotRes.updatedWallet.availableUsdt, 2);
    handleSaveProfile({
      ...curProf,
      paperBalance: botMode === 'PAPER' ? nextAvail : curProf.paperBalance,
      demoBalance: botMode === 'DEMO' ? nextAvail : curProf.demoBalance,
      liveBalance: botMode === 'LIVE' ? nextAvail : curProf.liveBalance,
      dailyLossProtection: nextProtection,
      wallets: {
        ...(curProf.wallets || {}),
        [botMode]: spotRes.updatedWallet,
      },
      spotHoldings: {
        ...(curProf.spotHoldings || {}),
        [botMode]: spotRes.updatedHoldings,
      },
    });

    const pnlText = `${spotRes.realizedPnl >= 0 ? '+' : ''}$${spotRes.realizedPnl.toFixed(2)}`;
    if (reconciled.trippedNow || reconciled.pausedCount > 0) {
      const cbReason =
        reconciled.tripReason ||
        nextProtection.trippedReason ||
        `Daily limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} losses)`;
      showToast(
        `🛑 CIRCUIT BREAKER: ${cbReason} · Sold ${targetBot.pair} (${pnlText}) & paused ${reconciled.pausedCount} running bot(s).`
      );
      dispatchRealtimeTelegramAlert(
        'BOT_STOPPED',
        `Circuit Breaker (${reconciled.pausedModes.join('/') || botMode})`,
        formatBotStoppedTelegramMessage({
          trigger: 'CIRCUIT_BREAKER',
          mode: reconciled.pausedModes[0] || botMode,
          pausedCount: reconciled.pausedCount,
          reason: cbReason,
          language: curProf.language || 'en',
        })
      );
    } else {
      showToast(`⚡ [QUICK SELL · ${botMode}] Sold ${targetBot.pair} @ $${(finalExecutedOrder?.price || ticker.price).toLocaleString()} (${pnlText} USDT)`);
    }
    if (finalExecutedOrder) {
      dispatchRealtimeTelegramAlert(
        'TRADE',
        `Quick Sell ${targetBot.pair} (${pnlText})`,
        formatTradeTelegramMessage({
          order: finalExecutedOrder,
          bot: finalBot,
          mode: botMode,
          language: curProf.language || 'en',
        }),
        `order:${finalExecutedOrder.id}`
      );
    }
  };

  // Bulk pause / resume bots (preserves manual pause tracking & enforces Circuit Breaker lock)
  const handleBulkBotStatus = (botIds: string[], targetStatus: BotStatus) => {
    if (botIds.length === 0) return;
    const idSet = new Set(botIds);
    let updatedCount = 0;
    let blockedCount = 0;
    const updated: BotModel[] = botsRef.current.map((b) => {
      if (idSet.has(b.id) && b.status !== targetStatus) {
        if (targetStatus === 'RUNNING' && isModeBlockedByDailyLimit(b.mode || 'PAPER')) {
          blockedCount += 1;
          return b;
        }
        updatedCount += 1;
        return toggleBotManualPause(b, targetStatus);
      }
      return b;
    });
    if (updatedCount > 0) {
      handleSaveBots(updated);
    }
    if (targetStatus === 'PAUSED') {
      showToast(`⏸️ ${updatedCount > 0 ? updatedCount : botIds.length} bot(s) paused.`);
    } else if (blockedCount > 0 && updatedCount === 0) {
      const prot = normalizeDailyLossProtection(
        profileRef.current.dailyLossProtection,
        new Date(),
        profileRef.current.timezone || getActiveTimeZone()
      );
      showToast(`🛑 Daily Loss Circuit Breaker (${prot.currentDayLosses}/${prot.maxLossesPerDay}) is active! Reset or clear Circuit Breaker before resuming.`);
    } else if (blockedCount > 0) {
      showToast(`▶️ ${updatedCount} bot(s) resumed. 🛑 ${blockedCount} bot(s) kept PAUSED by Daily Loss Circuit Breaker.`);
    } else {
      showToast(`▶️ ${updatedCount > 0 ? updatedCount : botIds.length} bot(s) resumed.`);
    }
  };

  // Bulk delete bots (releases all open order reservations back to available wallet/holdings)
  const handleBulkDeleteBots = (
    botIds: string[],
    options?: { pauseAutoSpotPilot?: boolean; pauseAutoFuturesPilot?: boolean }
  ) => {
    if (botIds.length === 0) return;
    if (!tradingSyncTrackerRef.current.deletedBotIds) {
      tradingSyncTrackerRef.current.deletedBotIds = new Set<string>();
    }
    botIds.forEach((id) => {
      locallyDeletedBotIdsRef.current.add(id);
      tradingSyncTrackerRef.current.deletedBotIds!.add(id);
    });
    storage.addDeletedBotIds(botIds, firebaseUser?.uid);
    const idSet = new Set(botIds);
    const prevCount = botsRef.current.length;
    const removed = botsRef.current.filter((b) => idSet.has(b.id));
    const updated = botsRef.current.filter((b) => !idSet.has(b.id));
    const removedCount = prevCount - updated.length;
    handleSaveBots(updated);
    releaseDeletedBotsReservations(removed);

    const curProf = profileRef.current;
    const pauseNowMs = Date.now();
    const pauseSpot = Boolean(options?.pauseAutoSpotPilot && curProf.autoSpotPilot?.enabled);
    const pauseFutures = Boolean(options?.pauseAutoFuturesPilot && curProf.autoFuturesPilot?.enabled);
    if (pauseSpot || pauseFutures) {
      handleSaveProfile({
        ...curProf,
        ...(pauseSpot && curProf.autoSpotPilot
          ? { autoSpotPilot: { ...curProf.autoSpotPilot, enabled: false, updatedAt: pauseNowMs } }
          : {}),
        ...(pauseFutures && curProf.autoFuturesPilot
          ? { autoFuturesPilot: { ...curProf.autoFuturesPilot, enabled: false, updatedAt: pauseNowMs } }
          : {}),
      });
    }

    if (firebaseUser && approvedRef.current) {
      const firestoreDeletePromise =
        updated.length === 0
          ? deleteAllTradingBotsFromFirestore(firebaseUser.uid, tradingSyncTrackerRef.current)
          : deleteTradingBotsBatchFromFirestore(
              firebaseUser.uid,
              botIds,
              tradingSyncTrackerRef.current
            );
      void firestoreDeletePromise.catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (msg) {
          showToast(`⚠️ Cloud bot cleanup delayed: ${msg}`);
        }
      });
      void deleteBotsOnServerRunner({
        botIds,
        pauseAutoSpotPilot: pauseSpot,
        pauseAutoFuturesPilot: pauseFutures,
        cachedToken: cachedIdTokenRef.current,
      })
        .then((res) => {
          if (res?.success && typeof res.serverRevision === 'number') {
            knownServerRevisionRef.current = Math.max(knownServerRevisionRef.current, res.serverRevision);
          }
        })
        .finally(() => {
          if (initialServerPullCompletedRef.current) {
            void pushSnapshotToServerRunner({
              syncReason: 'USER_ACTION',
              clientVisible: typeof document === 'undefined' ? true : !document.hidden,
              keepalive: false,
            });
          }
        });
    } else if (initialServerPullCompletedRef.current) {
      void pushSnapshotToServerRunner({
        syncReason: 'USER_ACTION',
        clientVisible: typeof document === 'undefined' ? true : !document.hidden,
        keepalive: false,
      });
    }
    const autoSpotStillOn = Boolean(profileRef.current.autoSpotPilot?.enabled) && !pauseSpot;
    const autoFutStillOn = Boolean(profileRef.current.autoFuturesPilot?.enabled) && !pauseFutures;
    if (updated.length === 0 && (autoSpotStillOn || autoFutStillOn)) {
      const activePilots = [
        autoSpotStillOn ? 'Auto-Spot Pilot' : null,
        autoFutStillOn ? 'Auto-Futures Pilot' : null,
      ]
        .filter(Boolean)
        .join(' & ');
      showToast(
        `🗑️ ${removedCount} bot(s) stopped and deleted. ⚠️ ${activePilots} is still ON and will auto-launch new bots unless paused.`
      );
    } else if (pauseSpot || pauseFutures) {
      showToast(`🗑️ ${removedCount} bot(s) deleted & Auto-Pilot paused.`);
    } else {
      showToast(`🗑️ ${removedCount} bot(s) stopped and deleted.`);
    }
  };

  // Panic Switch Trigger (preserves already manually paused bots)
  const handleTriggerPanic = () => {
    const nextState = !profile.panicKillSwitchActive;
    const updatedProfile = { ...profile, panicKillSwitchActive: nextState };
    handleSaveProfile(updatedProfile);

    if (nextState) {
      const panicCount = botsRef.current.filter((b) => b.status === 'RUNNING').length;
      const pausedBots: BotModel[] = botsRef.current.map((b) =>
        b.status === 'RUNNING'
          ? {
              ...b,
              status: 'PAUSED' as BotStatus,
              pausedBy: 'PANIC',
              pauseReason: 'Emergency Panic Switch activated',
            }
          : b
      );
      handleSaveBots(pausedBots);
      showToast('🚨 EMERGENCY PANIC SWITCH ACTIVATED! All running bots paused.');
      dispatchRealtimeTelegramAlert(
        'BOT_STOPPED',
        `Panic Switch (${panicCount} paused)`,
        formatBotStoppedTelegramMessage({
          trigger: 'PANIC_SWITCH',
          mode: modeRef.current,
          pausedCount: panicCount,
          reason: 'Emergency Panic Kill-Switch triggered by user',
          language: profileRef.current?.language || 'en',
        })
      );
    } else {
      showToast('Panic Switch Deactivated. Bots can now be resumed.');
    }
  };

  // Account-wide Daily & Consecutive Loss Auto-Pause Circuit Breaker
  const handleTriggerCircuitBreaker = (
    newLossCount: number,
    reason: string,
    targetMode: Mode = modeRef.current,
    protectionOverride?: DailyLossProtection
  ) => {
    const latestBots = botsRef.current;
    const latestProfile = profileRef.current;

    const activeTz = latestProfile.timezone || getActiveTimeZone();
    const baseProtection = normalizeDailyLossProtection(
      protectionOverride || latestProfile.dailyLossProtection,
      new Date(),
      activeTz
    );
    const maxDaily = Math.max(1, baseProtection.maxLossesPerDay || 3);
    const maxConsec = Math.max(1, baseProtection.consecutiveLossLimit || 3);
    const effectiveLosses = Math.max(baseProtection.currentDayLosses || 0, newLossCount);
    const isGlobalThreshold =
      (baseProtection.enabled && effectiveLosses >= maxDaily) ||
      (baseProtection.autoPauseBots !== false && (baseProtection.consecutiveLosses || 0) >= maxConsec);

    const candidateProtection: DailyLossProtection = {
      ...baseProtection,
      currentDayLosses: effectiveLosses,
      isCircuitBreakerTripped: true,
      trippedAt: new Date().toISOString(),
      trippedReason: reason,
      trippedMode: isGlobalThreshold ? undefined : targetMode,
    };
    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: latestBots,
      protection: candidateProtection,
      orders: ordersRef.current,
      fallbackMode: targetMode,
      timeZone: activeTz,
      profile: latestProfile,
    });
    handleSaveBots(reconciled.bots);

    const updatedProfile: UserProfile = {
      ...latestProfile,
      dailyLossProtection: reconciled.protection,
    };
    handleSaveProfile(updatedProfile);

    const modesLabel =
      reconciled.pausedModes.length > 0 ? reconciled.pausedModes.join('/') : targetMode;
    showToast(
      `🛑 CIRCUIT BREAKER (${modesLabel}): ${reason} · Paused ${reconciled.pausedCount} running bot(s).`
    );
    dispatchRealtimeTelegramAlert(
      'BOT_STOPPED',
      `Circuit Breaker (${modesLabel})`,
      formatBotStoppedTelegramMessage({
        trigger: 'CIRCUIT_BREAKER',
        mode: reconciled.pausedModes[0] || targetMode,
        pausedCount: reconciled.pausedCount,
        reason,
        language: latestProfile.language || 'en',
      })
    );
  };

  // Advance daily & consecutive loss protection counters independently with UTC calendar day reset
  const recordDailyLossCount = (lossIncrement: number = 1, targetMode: Mode = modeRef.current) => {
    if (lossIncrement <= 0) return;
    const latestProfile = profileRef.current;
    const { protection: nextProtection, shouldTrip, tripReason } = recordLossOnProtection(
      latestProfile.dailyLossProtection,
      lossIncrement,
      new Date(),
      latestProfile.timezone || getActiveTimeZone()
    );

    if (shouldTrip) {
      handleTriggerCircuitBreaker(
        nextProtection.currentDayLosses,
        tripReason || `Daily limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} losses)`,
        targetMode,
        nextProtection
      );
    } else {
      const updatedProfile: UserProfile = {
        ...latestProfile,
        dailyLossProtection: nextProtection,
      };
      handleSaveProfile(updatedProfile);
      showToast(
        `⚠️ Loss registered (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay} today · Consecutive ${nextProtection.consecutiveLosses}/${nextProtection.consecutiveLossLimit}).`
      );
    }
  };

  // Simulate a trade loss manually via Risk Test button
  const handleSimulateLoss = () => {
    const latestBots = botsRef.current;
    const latestTickers = tickersRef.current;
    const latestMode = modeRef.current;

    const targetBot = latestBots.find((b) => (b.mode || 'PAPER') === latestMode) || latestBots[0];
    const sampleTicker = (targetBot ? latestTickers.find((t) => t.symbol === targetBot.pair) : null) || latestTickers[0] || { symbol: 'BTC/USDT', price: 65000 };
    const lossTotal = Number((sampleTicker.price * 0.05).toFixed(2));
    const lossAmount = Number((lossTotal * 0.02).toFixed(2));
    const lossOrder: Order = {
      id: `ord_loss_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      botId: targetBot?.id,
      symbol: targetBot?.pair || sampleTicker.symbol,
      side: 'SELL',
      type: 'STOP_LOSS',
      price: sampleTicker.price,
      amount: 0.05,
      total: lossTotal,
      fee: 2.50,
      status: 'FILLED',
      timestamp: new Date().toISOString(),
      isDemo: latestMode !== 'LIVE',
      mode: latestMode,
      outcome: 'LOSS',
      pnl: -lossAmount,
      reason: `Simulated Circuit Breaker Stop-Loss (-$${lossAmount.toFixed(2)} USDT)`,
    };
    const nextLossOrders = [lossOrder, ...ordersRef.current.filter((o) => o.id !== lossOrder.id)];
    handleSaveOrders(nextLossOrders);

    if (targetBot) {
      const updatedBots = latestBots.map((b) => {
        if (b.id !== targetBot.id) return b;
        const nextPnL = Number((b.totalPnL - lossAmount).toFixed(2));
        return {
          ...b,
          totalPnL: nextPnL,
          pnlPercent: Number(((nextPnL / (b.config.investmentAmount || 5000)) * 100).toFixed(2)),
          lossCount: b.lossCount + 1,
          tradesExecuted: b.tradesExecuted + 1,
        };
      });
      handleSaveBots(updatedBots);
    }

    recordDailyLossCount(1, latestMode);
  };

  // Reset daily losses counter
  const handleResetDailyLosses = () => {
    const curProf = profileRef.current;
    const updatedProfile: UserProfile = {
      ...curProf,
      dailyLossProtection: {
        ...curProf.dailyLossProtection,
        currentDayLosses: 0,
        consecutiveLosses: 0,
        isCircuitBreakerTripped: false,
        trippedAt: undefined,
        trippedReason: undefined,
        trippedMode: undefined,
        lastResetAtMs: Date.now(),
      }
    };
    handleSaveProfile(updatedProfile);
    showToast('🔄 Daily loss counter reset to 0. Circuit breaker cleared.');
  };

  // Resume ONLY eligible circuit-breaker-paused bots across affected mode(s) (preserves manual pauses)
  const handleResumeBotsFromCircuitBreaker = () => {
    const curProf = profileRef.current;
    const resumeTarget: Mode | 'ALL' = curProf.dailyLossProtection?.trippedMode || 'ALL';
    const resumedBots = resumeCircuitBreakerBots(botsRef.current, resumeTarget);
    handleSaveBots(resumedBots);

    const updatedProfile: UserProfile = {
      ...curProf,
      dailyLossProtection: {
        ...curProf.dailyLossProtection,
        currentDayLosses: 0,
        consecutiveLosses: 0,
        isCircuitBreakerTripped: false,
        trippedAt: undefined,
        trippedReason: undefined,
        trippedMode: undefined,
        lastResetAtMs: Date.now(),
      }
    };
    handleSaveProfile(updatedProfile);
    showToast(
      `🟢 Resumed circuit-breaker paused ${resumeTarget === 'ALL' ? 'bots across all modes' : `${resumeTarget} bots`}! Manually paused bots remain paused.`
    );
  };

  // Update Daily Loss Protection configuration (e.g. 2 or 3 losses threshold) and immediately enforce if already reached
  const handleUpdateDailyLossProtection = (patch: Partial<DailyLossProtection>) => {
    const curProf = profileRef.current;
    const candidateProtection: DailyLossProtection = {
      ...curProf.dailyLossProtection,
      ...patch,
    };
    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: botsRef.current,
      protection: candidateProtection,
      orders: ordersRef.current,
      fallbackMode: modeRef.current,
      timeZone: curProf.timezone || getActiveTimeZone(),
      profile: curProf,
    });
    if (reconciled.botsChanged) {
      handleSaveBots(reconciled.bots);
    }
    const updatedProfile: UserProfile = {
      ...curProf,
      dailyLossProtection: reconciled.protection,
    };
    handleSaveProfile(updatedProfile);
    if (reconciled.trippedNow || reconciled.pausedCount > 0) {
      const cbReason =
        reconciled.tripReason ||
        reconciled.protection.trippedReason ||
        `Daily loss limit reached (${reconciled.protection.currentDayLosses}/${reconciled.protection.maxLossesPerDay})`;
      showToast(`🛑 Daily loss protection updated & Circuit Breaker paused ${reconciled.pausedCount} running bot(s): ${cbReason}`);
    } else {
      showToast('✅ Daily loss protection settings updated.');
    }
  };

  // Update AI Emotional Filter & Market Panic Auto-Guard settings
  const handleUpdateEmotionalFilter = (patch: Partial<EmotionalFilterConfig>) => {
    const currentConfig = normalizeEmotionalFilterConfig(profileRef.current.emotionalFilter);
    const updatedProfile: UserProfile = {
      ...profileRef.current,
      emotionalFilter: {
        ...currentConfig,
        ...patch,
      },
    };
    handleSaveProfile(updatedProfile);
    showToast('🧠 AI Emotional Filter settings updated.');
  };

  // Demo API key handlers
  const handleAddDemoKey = (key: DemoApiKey) => {
    const updated = [...demoKeys, key];
    setDemoKeys(updated);
    storage.saveDemoApiKeys(updated);
    showToast('New Demo API Key Generated!');
  };

  const handleRevokeDemoKey = (keyId: string) => {
    const updated = demoKeys.filter(k => k.id !== keyId);
    setDemoKeys(updated);
    storage.saveDemoApiKeys(updated);
  };

  const activeModeWallet = useMemo(
    () => ensureModeWallet(profile, mode, bots, orders),
    [profile, mode, bots, orders]
  );
  const activeEquitySummary = useMemo(
    () => calculateWalletEquitySummary(activeModeWallet, tickers),
    [activeModeWallet, tickers]
  );
  const paperSpotWallet = useMemo(
    () => (mode === 'PAPER' ? activeModeWallet : ensureModeWallet(profile, 'PAPER', bots, orders)),
    [mode, activeModeWallet, profile, bots, orders]
  );
  const paperSpotEquitySummary = useMemo(
    () => (mode === 'PAPER' ? activeEquitySummary : calculateWalletEquitySummary(paperSpotWallet, tickers)),
    [mode, activeEquitySummary, paperSpotWallet, tickers]
  );
  const paperSpotInvested = useMemo(
    () => getWalletNetInvestedUsdt(paperSpotWallet),
    [paperSpotWallet]
  );
  const paperFuturesInvested = useMemo(
    () =>
      roundDec(
        Math.max(0, Number(profile.futuresPaperInitialBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)),
        2
      ),
    [profile.futuresPaperInitialBalance]
  );
  const paperCryptoInvestedTotal = useMemo(
    () => roundDec(paperSpotInvested + paperFuturesInvested, 2),
    [paperSpotInvested, paperFuturesInvested]
  );
  const futuresPaperSummary = useMemo(
    () =>
      calculateFuturesPaperAccountSummary(
        bots,
        profile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE,
        tickers,
        'PAPER'
      ),
    [bots, profile.futuresPaperBalance, tickers]
  );
  const paperCombinedEquity = useMemo(
    () => roundDec(paperSpotEquitySummary.totalEquity + futuresPaperSummary.totalFuturesEquity, 2),
    [paperSpotEquitySummary.totalEquity, futuresPaperSummary.totalFuturesEquity]
  );
  const consolidatedProfitSummary = useMemo(
    () =>
      buildConsolidatedProfitSummary({
        bots,
        orders,
        externalTrades: externalPlatforms.trades,
        modeFilter: mode,
      }),
    [bots, orders, externalPlatforms.trades, mode]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center font-mono text-xs">
        Initializing AUVYQ Security & Trading Engine...
      </div>
    );
  }

  if (!isAccountApproved) {
    return (
      <AuthScreen
        firebaseUser={firebaseUser}
        userAccount={userAccount}
        accountLoading={accountLoading}
        accountError={accountError}
        language={profile.language || 'en'}
        platformConfig={platformConfig}
        onToggleLanguage={() => {
          const currentLang = profile.language || 'en';
          const nextLang = currentLang === 'en' ? 'ta' : currentLang === 'ta' ? 'si' : 'en';
          handleSaveProfile({ ...profile, language: nextLang });
        }}
        onAccountSynced={(acc) => {
          setAccountError(null);
          setUserAccount(acc);
        }}
        onRetrySync={async () => {
          if (!firebaseUser) return;
          setAccountLoading(true);
          setAccountError(null);
          try {
            const synced = await ensureUserDocument(firebaseUser);
            if (synced) setUserAccount(synced);
          } catch (err) {
            const anyErr = err as { code?: string; message?: string };
            const msg = err instanceof Error ? err.message : 'Unable to connect to Firestore.';
            if (
              err instanceof DuplicateEmailRegistrationError ||
              anyErr?.code === DUPLICATE_EMAIL_ERROR_CODE
            ) {
              preserveAccountErrorRef.current = msg;
              await logoutAccount().catch(() => {});
            }
            setAccountError(msg);
          } finally {
            setAccountLoading(false);
          }
        }}
      />
    );
  }

  return (
    <div className="h-dvh overflow-hidden bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-300 w-full max-w-full">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-4 sm:right-6 z-[80] bg-slate-900 border border-emerald-500 text-emerald-300 px-3 sm:px-4 py-2 sm:py-3 rounded-xl shadow-2xl font-mono text-xs animate-bounce flex items-center gap-2 max-w-[90vw]">
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Top Navbar: Sidebar toggle on mobile + AUVYQ bot, Notification, Language switch */}
      <Navbar
        setActiveTab={handleSelectTab}
        mode={mode}
        bots={bots}
        profile={profile}
        netProfitUsd={consolidatedProfitSummary.totalRealizedPnl}
        pnlScope={mode}
        onOpenProfitHub={() => handleSidebarNavigate('profit')}
        onToggleMobileSidebar={() => {
          if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
            setIsDesktopSidebarCollapsed((c) => !c);
          } else {
            setIsMobileSidebarOpen((v) => !v);
          }
        }}
        onOpenNotifications={() => {
          setUnreadNotificationsCount(0);
          setIsNewsDrawerOpen(true);
        }}
        onToggleLanguage={() => {
          const currentLang = profile.language || 'en';
          const nextLang = currentLang === 'en' ? 'ta' : currentLang === 'ta' ? 'si' : 'en';
          handleSaveProfile({ ...profile, language: nextLang });
          showToast(
            nextLang === 'ta' ? '🌐 தமிழ் மொழி தேர்வு செய்யப்பட்டது' :
            nextLang === 'si' ? '🌐 සිංහල භාෂාව තෝරා ගන්නා ලදී' :
            '🌐 Switched to English'
          );
        }}
        onChangeTimezone={(tz) => {
          const nextTz = setActiveTimeZone(tz);
          handleSaveProfile({ ...profile, timezone: nextTz });
          showToast(`🕒 Timezone updated to ${nextTz}`);
        }}
        unreadCount={unreadNotificationsCount}
        onOpenProSuite={() => setShowProSuiteModal(true)}
        onSignOut={() => {
          void logoutAccount();
        }}
      />

      {/* Responsive Workspace Shell: Sidebar + Main Content */}
      <div className="flex-1 flex w-full min-w-0 min-h-0 overflow-hidden">
        <Sidebar
          activeSection={sidebarSection}
          activeSubMode={sidebarSubMode}
          onNavigate={handleSidebarNavigate}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          isDesktopCollapsed={isDesktopSidebarCollapsed}
          onToggleDesktopCollapse={() => setIsDesktopSidebarCollapsed((c) => !c)}
          language={profile.language}
          runningFuturesCount={(bots || []).filter((b) => b && b.status === 'RUNNING' && b.strategy === 'FUTURES_GRID').length}
          runningSpotCount={(bots || []).filter((b) => b && b.status === 'RUNNING' && b.strategy !== 'FUTURES_GRID').length}
          openMt5Count={externalPlatforms.trades.filter((t) => t.platform === 'MT5' && t.status === 'OPEN').length}
          openQuotexCount={externalPlatforms.trades.filter((t) => t.platform === 'QUOTEX' && t.status === 'OPEN').length}
          openPocketCount={externalPlatforms.trades.filter((t) => t.platform === 'POCKET_OPTION' && t.status === 'OPEN').length}
          netProfitUsd={consolidatedProfitSummary.totalRealizedPnl}
          activeTournamentsCount={tournaments.filter((t) => t.status === 'ACTIVE').length}
          isSuperAdmin={userAccount?.role === 'SUPER_ADMIN'}
          totalUsersCount={adminUsers.length}
          pendingUsersCount={adminUsers.filter((u) => u.accountStatus === 'PENDING_APPROVAL').length}
          userEmail={firebaseUser?.email || profile.email}
          onSignOut={() => {
            void logoutAccount();
          }}
        />

      {/* Main Content Area (independent scroll pane so Navbar & Sidebar never scroll away) */}
      <main className="flex-1 h-full min-w-0 min-h-0 overflow-y-auto overflow-x-clip overscroll-contain">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-10">
        <ErrorBoundary
          resetKey={`${sidebarSection}:${sidebarSubMode}:${activeTab}:${mode}:${botMarketScope}`}
          fallbackTitle="Trading Workspace Recovery"
          onRecoverHome={() => handleSidebarNavigate('dashboard')}
        >
        <Suspense
          fallback={
            <div className="py-12 flex items-center justify-center text-xs font-mono text-slate-400">
              Loading trading workspace...
            </div>
          }
        >
        {sidebarSection === 'wallet' && (
          <WalletDashboard
            uid={firebaseUser?.uid}
            profile={profile}
            mode={mode}
            setMode={handleSelectMode}
            activeWallet={activeModeWallet}
            equitySummary={activeEquitySummary}
            paperSpotEquitySummary={paperSpotEquitySummary}
            spotInvestedCapital={paperSpotInvested}
            futuresInitialBalance={paperFuturesInvested}
            futuresPaperSummary={futuresPaperSummary}
            tickers={tickers}
            exchangeKeys={exchangeKeys}
            wallets={wallets}
            transfers={transfers}
            externalPlatforms={externalPlatforms}
            language={profile.language}
            onUpdateSimulatedBalance={handleUpdateSimulatedBalance}
            onUpdateFuturesPaperBalance={handleUpdateFuturesPaperBalance}
            onUpdateBalancesFromTransfer={(patch) => {
              handleSaveProfile({
                ...profileRef.current,
                ...patch,
              });
            }}
            onOpenExchangeSettings={openExchangeSettings}
            onLiquidateSpotHoldings={(assets) => handleReleaseIdleSpotToUsdt(assets, mode)}
            onNotify={showToast}
          />
        )}

        {sidebarSection === 'mt5' && (
          <Mt5BotWorkspace
            subMode={sidebarSubMode}
            onSelectSubMode={(sub) => {
              setSidebarSubMode(sub);
              if (sub !== 'HISTORY' && sub !== modeRef.current) {
                handleSelectMode(sub);
              }
            }}
            balances={externalPlatforms.balances.MT5}
            configs={externalPlatforms.configs.MT5}
            trades={externalPlatforms.trades}
            language={profile.language}
            onUpdateBalance={(targetMode, amount) => {
              updateExternalPlatforms((prev) => ({
                ...prev,
                balances: {
                  ...prev.balances,
                  MT5: { ...prev.balances.MT5, [targetMode]: roundAmount(amount, 2) },
                },
              }));
              showToast(`Updated MT5 ${targetMode} balance to $${amount.toFixed(2)}`);
            }}
            onUpdateConfig={(targetMode, patch) => {
              updateExternalPlatforms((prev) => ({
                ...prev,
                configs: {
                  ...prev.configs,
                  MT5: {
                    ...prev.configs.MT5,
                    [targetMode]: { ...prev.configs.MT5[targetMode], ...patch },
                  },
                },
              }));
            }}
            onOpenTrade={handleOpenExternalTrade}
            onCloseTrade={handleCloseMt5Trade}
            onClearHistory={() => {
              updateExternalPlatforms((prev) => ({
                ...prev,
                trades: prev.trades.filter((t) => !(t.platform === 'MT5' && t.status === 'SETTLED')),
              }));
              showToast('Cleared settled MT5 trade history.');
            }}
            onSendTelegramSignal={(subject, html) =>
              dispatchRealtimeTelegramAlert('TRADE', subject, html, `mt5:${Date.now()}`)
            }
            onNotify={showToast}
          />
        )}

        {(sidebarSection === 'quotex' || sidebarSection === 'pocket-option') && (
          <BinaryBotWorkspace
            platform={sidebarSection === 'quotex' ? 'QUOTEX' : 'POCKET_OPTION'}
            subMode={sidebarSubMode}
            onSelectSubMode={(sub) => {
              setSidebarSubMode(sub);
              if (sub !== 'HISTORY' && sub !== modeRef.current) {
                handleSelectMode(sub);
              }
            }}
            balances={
              sidebarSection === 'quotex'
                ? externalPlatforms.balances.QUOTEX
                : externalPlatforms.balances.POCKET_OPTION
            }
            configs={
              sidebarSection === 'quotex'
                ? externalPlatforms.configs.QUOTEX
                : externalPlatforms.configs.POCKET_OPTION
            }
            trades={externalPlatforms.trades}
            language={profile.language}
            onUpdateBalance={(targetMode, amount) => {
              const pid: ExternalPlatformId = sidebarSection === 'quotex' ? 'QUOTEX' : 'POCKET_OPTION';
              updateExternalPlatforms((prev) => ({
                ...prev,
                balances: {
                  ...prev.balances,
                  [pid]: { ...prev.balances[pid], [targetMode]: roundAmount(amount, 2) },
                },
              }));
              showToast(`Updated ${pid} ${targetMode} balance to $${amount.toFixed(2)}`);
            }}
            onUpdateConfig={(targetMode, patch) => {
              const pid: ExternalPlatformId = sidebarSection === 'quotex' ? 'QUOTEX' : 'POCKET_OPTION';
              updateExternalPlatforms((prev) => ({
                ...prev,
                configs: {
                  ...prev.configs,
                  [pid]: {
                    ...prev.configs[pid],
                    [targetMode]: { ...prev.configs[pid][targetMode], ...patch },
                  },
                },
              }));
            }}
            onOpenTrade={handleOpenExternalTrade}
            onSettleTrade={handleSettleBinaryTrade}
            onClearHistory={() => {
              const pid: ExternalPlatformId = sidebarSection === 'quotex' ? 'QUOTEX' : 'POCKET_OPTION';
              updateExternalPlatforms((prev) => ({
                ...prev,
                trades: prev.trades.filter((t) => !(t.platform === pid && t.status === 'SETTLED')),
              }));
              showToast(`Cleared settled ${pid} trade history.`);
            }}
            onSendTelegramSignal={(subject, html) =>
              dispatchRealtimeTelegramAlert('TRADE', subject, html, `bin:${Date.now()}`)
            }
            onNotify={showToast}
          />
        )}

        {sidebarSection === 'profit' && (
          <ProfitDashboard
            bots={bots}
            orders={orders}
            tickers={tickers}
            externalTrades={externalPlatforms.trades}
            activeMode={mode}
            language={profile.language}
            userId={firebaseUser?.uid}
            onNavigateToSection={(sec) => handleSidebarNavigate(sec)}
            onClearHistory={handleClearHistory}
            onOptimizeFuturesBots={handleOptimizeFuturesBots}
            spotInvestedCapital={paperSpotInvested}
            futuresInvestedCapital={paperFuturesInvested}
            paperSpotEquity={paperSpotEquitySummary.totalEquity}
            paperFuturesEquity={futuresPaperSummary.totalFuturesEquity}
            spotUnrealizedPnl={paperSpotEquitySummary.unrealizedPnl}
          />
        )}

        <CoinScannerSingleBotWorkspace
          isVisible={sidebarSection === 'coin-scanner-bot'}
          tickers={tickers}
          userId={firebaseUser?.uid}
          language={profile.language}
          defaultTelegramToken={profile.notifications?.telegramBotToken}
          defaultTelegramChatId={profile.notifications?.telegramChatId}
          morningGreetingEnabled={profile.notifications?.morningGreetingEnabled !== false}
          profileMorningGreetingDate={profile.notifications?.lastMorningGreetingDate}
          onMorningGreetingSent={(dateKey, targetChatId) => {
            const curProf = profileRef.current;
            const profChatId = normalizeTelegramChatId(curProf.notifications?.telegramChatId);
            if (profChatId && profChatId === normalizeTelegramChatId(targetChatId)) {
              sentTelegramKeysRef.current.add(`morning_${dateKey}`);
              if (curProf.notifications?.lastMorningGreetingDate !== dateKey) {
                const nextProf: UserProfile = {
                  ...curProf,
                  notifications: {
                    ...curProf.notifications,
                    lastMorningGreetingDate: dateKey,
                  },
                };
                profileRef.current = nextProf;
                handleSaveProfile(nextProf);
              }
            }
          }}
          bots={bots}
          orders={orders}
          externalTrades={externalPlatforms.trades}
        />

        {sidebarSection === 'help-support' && (
          <HelpSupportDashboard
            language={profile.language}
            mode={mode}
            telegramConfigured={isTelegramConfigured(profile.notifications)}
            connectedExchangeName={connectedExchangeName || connectedDemoExchangeName}
            dailyLossProtection={profile.dailyLossProtection}
            onNavigateToSection={(sec) => handleSidebarNavigate(sec)}
            onOpenSettingsSubtab={(tab) => {
              setRequestedSettingsTab(tab);
              setSidebarSection('settings');
              setActiveTab('settings');
            }}
            onNotify={showToast}
          />
        )}

        {sidebarSection === 'ai-assistant' && (
          <AiAssistantLaunchView
            bots={bots}
            tickers={tickers}
            mode={mode}
            activeBalance={getBalanceForMode(profile, mode)}
            futuresBalance={mode === 'PAPER' ? profile.futuresPaperBalance : undefined}
            language={profile.language}
            onOpenCopilotModal={() => setIsCopilotOpen(true)}
            onOpenCopilotWithPrompt={(promptText, focusPair) => {
              setAiPrefillRequest({ text: promptText, pair: focusPair, nonce: Date.now() });
              setIsCopilotOpen(true);
            }}
            onDeployStrategy={(draft) => {
              setAiBotDraft(draft);
              setModalSymbol(draft.symbol);
              setIsCreateBotOpen(true);
            }}
          />
        )}

        {sidebarSection === 'strategy-effectiveness' && (
          <StrategyEffectivenessDashboard
            bots={bots}
            orders={orders}
            tickers={tickers}
            mode={mode}
            testWalletState={testWalletState}
            language={profile.language}
            onDeployStrategy={(draft) => {
              if (draft.targetMode && draft.targetMode !== modeRef.current) {
                handleSelectMode(draft.targetMode);
              }
              setAiBotDraft(draft);
              setModalSymbol(draft.symbol);
              setIsCreateBotOpen(true);
            }}
            onOpenCreateBot={(sym) => {
              setAiBotDraft(null);
              if (sym) setModalSymbol(sym);
              setIsCreateBotOpen(true);
            }}
            onOpenBacktest={() => {
              setBotMarketScope('FUTURES');
              setSidebarSection('crypto-futures');
              setActiveTab('bots');
            }}
          />
        )}

        {sidebarSection === 'community-feed' && (
          <CommunityFeedDashboard
            language={profile.language}
            profile={profile}
            currentUserUid={firebaseUser?.uid}
            currentUserName={userAccount?.displayName || profile.name}
            isAccountApproved={isAccountApproved}
            isAdmin={userAccount?.role === 'SUPER_ADMIN'}
            onNotify={showToast}
          />
        )}

        {(sidebarSection === 'super-admin-users' || sidebarSection === 'super-admin-offers') &&
          userAccount?.role === 'SUPER_ADMIN' &&
          userAccount && (
          <SuperAdminPanel
            currentAdmin={userAccount}
            users={adminUsers}
            emailLocks={emailLocks}
            auditLogs={auditLogs}
            platformConfig={platformConfig}
            initialWorkspaceTab={sidebarSection === 'super-admin-offers' ? 'OFFERS_REFERRALS' : 'USERS'}
            language={profile.language}
            onNotify={showToast}
          />
        )}

        {sidebarSection === 'tournaments' && (
          <TournamentHub
            tournaments={tournaments}
            currentUser={userAccount}
            profile={profile}
            bots={bots}
            orders={orders}
            tickers={tickers}
            mode={mode}
            language={profile.language}
            onOpenQuickTrade={(sym, targetMode, side) => {
              if (targetMode && targetMode !== modeRef.current) {
                handleSelectMode(targetMode);
              }
              setModalSymbol(sym || 'BTC/USDT');
              setQuickTradeInitialSide(side || 'BUY');
              setIsQuickTradeOpen(true);
            }}
            onNotify={showToast}
          />
        )}

        {sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' &&
          activeTab === 'home' && (
          <MarketOverview
            tickers={tickers}
            bots={bots}
            mode={mode}
            setMode={handleSelectMode}
            paperBalance={profile.paperBalance ?? 50000}
            demoBalance={profile.demoBalance ?? 0}
            liveBalance={profile.liveBalance ?? 0}
            reservedBalance={activeEquitySummary.reservedUsdt}
            totalEquity={mode === 'PAPER' ? paperCombinedEquity : activeEquitySummary.totalEquity}
            spotMarketValue={activeEquitySummary.spotMarketValue}
            unrealizedPnl={activeEquitySummary.unrealizedPnl}
            futuresPaperBalance={futuresPaperSummary.availableMargin}
            futuresLockedMargin={futuresPaperSummary.lockedMargin}
            futuresUnrealizedPnl={futuresPaperSummary.unrealizedPnl}
            futuresTotalEquity={futuresPaperSummary.totalFuturesEquity}
            spotInvestedCapital={paperSpotInvested}
            futuresInitialBalance={paperFuturesInvested}
            onUpdateSimulatedBalance={handleUpdateSimulatedBalance}
            onUpdateFuturesPaperBalance={handleUpdateFuturesPaperBalance}
            onReleaseIdleSpotToUsdt={() => handleReleaseIdleSpotToUsdt(undefined, mode)}
            connectedExchangeName={connectedExchangeName}
            connectedDemoExchangeName={connectedDemoExchangeName}
            onOpenExchangeSettings={openExchangeSettings}
            language={profile.language}
            lastSyncedTime={lastSyncedTime}
            isLiveSyncing={isLiveSyncing}
            dailyLossProtection={profile.dailyLossProtection}
            onResumeBots={handleResumeBotsFromCircuitBreaker}
            onRefreshLiveFeed={() => fetchLiveTickers(true)}
            onOpenQuickTrade={(sym) => {
              if (sym) setModalSymbol(sym);
              setIsQuickTradeOpen(true);
            }}
            onOpenCreateBot={(sym, preset?: TradingViewBotPreset) => {
              const targetSym = sym || 'BTC/USDT';
              if (preset?.strategy) {
                const base = (targetSym.split('/')[0] || 'BTC').toUpperCase();
                setAiBotDraft({
                  symbol: targetSym,
                  strategy: preset.strategy,
                  name:
                    preset.strategy === 'FUTURES_GRID'
                      ? `${base} Futures ${preset.futuresSide || 'Auto'} 3×`
                      : preset.strategy === 'GRID'
                      ? `${base} Spot Grid Bot`
                      : `${base} Smart Confluence Bot`,
                  leverage: preset.strategy === 'FUTURES_GRID' ? 3 : undefined,
                  futuresSide: preset.futuresSide,
                  marginType: preset.strategy === 'FUTURES_GRID' ? 'ISOLATED' : undefined,
                  investmentAmount: preset.strategy === 'FUTURES_GRID' ? 300 : 500,
                  rationale: `Launched directly from TradingView ${preset.marketType || 'SPOT'} chart for ${targetSym}.`,
                });
              } else {
                setAiBotDraft(null);
              }
              setModalSymbol(targetSym);
              setIsCreateBotOpen(true);
            }}
            onOpenAutoSpotLauncher={() => setIsAutoSpotOpen(true)}
            onOpenAutoFuturesLauncher={() => setIsAutoFuturesOpen(true)}
            onOpenCopilot={() => setIsCopilotOpen(true)}
            onSelectTab={handleSelectTab}
            onOpenAddPair={() => setIsAddPairOpen(true)}
            onEnsureTicker={(tk) => {
              const updated = storage.addTicker(tk);
              tickersRef.current = updated;
              setTickers(updated);
            }}
            onRemovePair={handleRemovePair}
            news={news}
            onSelectNewsItem={handleSelectNewsItem}
            onOpenNewsDrawer={() => setIsNewsDrawerOpen(true)}
            onRefreshNews={handleRefreshNews}
            isRefreshingNews={isNewsRefreshing}
          />
        )}

        {activeTab === 'bots' &&
          sidebarSubMode !== 'HISTORY' &&
          sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' && (
          <BotDashboard
            bots={bots}
            orders={orders}
            tickers={tickers}
            initialOrderBooks={orderBooksBySymbolRef.current}
            mode={mode}
            setMode={handleSelectMode}
            maintenanceOnly={sidebarSection === 'bot-maintenance'}
            marketScopeFilter={botMarketScope}
            onChangeMarketScope={(nextScope) => {
              setBotMarketScope(nextScope);
              if (nextScope === 'SPOT' && sidebarSection === 'crypto-futures') {
                setSidebarSection('crypto-spot');
              } else if (nextScope === 'FUTURES' && sidebarSection === 'crypto-spot') {
                setSidebarSection('crypto-futures');
              }
            }}
            paperBalance={profile.paperBalance ?? 50000}
            demoBalance={profile.demoBalance ?? 0}
            liveBalance={profile.liveBalance ?? 0}
            reservedBalance={activeEquitySummary.reservedUsdt}
            spotMarketValue={activeEquitySummary.spotMarketValue}
            totalEquity={mode === 'PAPER' ? paperCombinedEquity : activeEquitySummary.totalEquity}
            onUpdateSimulatedBalance={handleUpdateSimulatedBalance}
            onReleaseIdleSpotToUsdt={() => handleReleaseIdleSpotToUsdt(undefined, mode)}
            connectedExchangeName={connectedExchangeName}
            connectedDemoExchangeName={connectedDemoExchangeName}
            onOpenExchangeSettings={openExchangeSettings}
            language={profile.language}
            dailyLossProtection={profile.dailyLossProtection}
            onOpenCreateBot={(sym, preset?: TradingViewBotPreset) => {
              const targetSym = sym || 'BTC/USDT';
              if (preset?.strategy) {
                const base = (targetSym.split('/')[0] || 'BTC').toUpperCase();
                setAiBotDraft({
                  symbol: targetSym,
                  strategy: preset.strategy,
                  name:
                    preset.strategy === 'FUTURES_GRID'
                      ? `${base} Futures ${preset.futuresSide || 'Auto'} 3×`
                      : preset.strategy === 'GRID'
                      ? `${base} Spot Grid Bot`
                      : `${base} Smart Confluence Bot`,
                  leverage: preset.strategy === 'FUTURES_GRID' ? 3 : undefined,
                  futuresSide: preset.futuresSide,
                  marginType: preset.strategy === 'FUTURES_GRID' ? 'ISOLATED' : undefined,
                  investmentAmount: preset.strategy === 'FUTURES_GRID' ? 300 : 500,
                  rationale: `Launched directly from TradingView ${preset.marketType || 'SPOT'} chart for ${targetSym}.`,
                });
              } else {
                setAiBotDraft(null);
              }
              setModalSymbol(targetSym);
              setIsCreateBotOpen(true);
            }}
            onOpenQuickTrade={(sym) => {
              if (sym) setModalSymbol(sym);
              setIsQuickTradeOpen(true);
            }}
            onOpenAutoSpotLauncher={() => setIsAutoSpotOpen(true)}
            autoSpotPilotEnabled={Boolean(profile.autoSpotPilot?.enabled)}
            autoSpotMaxBots={profile.autoSpotPilot?.maxConcurrentBots || 3}
            autoScanStats={autoScanStats}
            onTriggerAutoSpotScanNow={() => {
              showToast(`🔎 Scanning 3,700+ Binance Spot pairs for confirmed uptrends (${modeRef.current})...`);
              void runAutoSpotScanAndDeploy(true);
            }}
            onToggleAutoSpotPilot={(enabled) => {
              const cur = profileRef.current;
              const prevPilot = cur.autoSpotPilot;
              const toggleNow = Date.now();
              const nextPilot: AutoSpotPilotConfig = {
                enabled,
                maxConcurrentBots: prevPilot?.maxConcurrentBots || 3,
                capitalPerBot: prevPilot?.capitalPerBot || 500,
                strategyPreference: prevPilot?.strategyPreference || 'AUTO',
                lastAutoLaunchAt: enabled ? 0 : prevPilot?.lastAutoLaunchAt,
                updatedAt: toggleNow,
              };
              handleSaveProfile({
                ...cur,
                autoSpotPilot: nextPilot,
              });
              if (initialServerPullCompletedRef.current) {
                void pushSnapshotToServerRunner({
                  syncReason: 'USER_ACTION',
                  clientVisible: typeof document === 'undefined' ? true : !document.hidden,
                  keepalive: false,
                });
              }
              if (enabled) {
                const activeM = modeRef.current;
                if ((activeM === 'DEMO' || activeM === 'LIVE') && !findExchangeKeyForExecution(exchangeKeysRef.current, activeM, 'SPOT')) {
                  showToast(`⚡ Auto-Select ON — connect ${activeM} Spot API Key in Settings to auto-create ${activeM} uptrend bots.`);
                } else {
                  showToast(`⚡ Auto-Select ON — scanning 3,700+ Binance Spot pairs for uptrend trades in ${activeM} mode...`);
                }
              } else {
                showToast('⏸️ Auto-Spot Pilot turned OFF');
              }
            }}
            futuresPaperBalance={futuresPaperSummary.availableMargin}
            futuresLockedMargin={futuresPaperSummary.lockedMargin}
            futuresUnrealizedPnl={futuresPaperSummary.unrealizedPnl}
            spotInvestedCapital={paperSpotInvested}
            futuresInitialBalance={paperFuturesInvested}
            spotUnrealizedPnl={paperSpotEquitySummary.unrealizedPnl}
            onUpdateFuturesPaperBalance={handleUpdateFuturesPaperBalance}
            onOpenQuickBacktest={() => setIsQuickBacktestOpen(true)}
            onOpenAutoFuturesLauncher={() => setIsAutoFuturesOpen(true)}
            autoFuturesPilotEnabled={Boolean(profile.autoFuturesPilot?.enabled)}
            autoFuturesMaxBots={profile.autoFuturesPilot?.maxConcurrentBots || 2}
            autoFuturesLeverage={profile.autoFuturesPilot?.leverage || 3}
            autoFuturesScanStats={autoFuturesScanStats}
            onTriggerAutoFuturesScanNow={() => {
              showToast(`🔥 Scanning Binance USD-M Futures contracts (${modeRef.current})...`);
              void runAutoFuturesScanAndDeploy(true);
            }}
            onToggleAutoFuturesPilot={(enabled) => {
              const cur = profileRef.current;
              const prevPilot = cur.autoFuturesPilot;
              const toggleNow = Date.now();
              const preservedMarginType: 'ISOLATED' | 'CROSS' =
                prevPilot?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';
              const nextPilot: AutoFuturesPilotConfig = {
                enabled,
                maxConcurrentBots: prevPilot?.maxConcurrentBots || 2,
                capitalPerBot: prevPilot?.capitalPerBot || 300,
                leverage: Math.max(1, Math.min(10, prevPilot?.leverage || 3)),
                marginType: preservedMarginType,
                sidePreference: prevPilot?.sidePreference || 'AUTO',
                lastAutoLaunchAt: enabled ? 0 : prevPilot?.lastAutoLaunchAt,
                userSetLeverage: prevPilot?.userSetLeverage,
                updatedAt: toggleNow,
              };
              handleSaveProfile({
                ...cur,
                autoFuturesPilot: nextPilot,
              });
              if (initialServerPullCompletedRef.current) {
                void pushSnapshotToServerRunner({
                  syncReason: 'USER_ACTION',
                  clientVisible: typeof document === 'undefined' ? true : !document.hidden,
                  keepalive: false,
                });
              }
              if (enabled) {
                const activeM = modeRef.current;
                if ((activeM === 'DEMO' || activeM === 'LIVE') && !findExchangeKeyForExecution(exchangeKeysRef.current, activeM, 'FUTURES')) {
                  showToast(`🔥 Auto-Futures ON — connect ${activeM} Futures API Key in Settings to deploy ${activeM} perpetual bots.`);
                } else {
                  showToast(`🔥 Auto-Futures Pilot ON (${nextPilot.leverage}x ${preservedMarginType}) — launching Futures bots in ${activeM} mode.`);
                }
              } else {
                showToast('⏸️ Auto-Futures Pilot turned OFF');
              }
            }}
            onUpdateAutoFuturesLeverage={(nextLev) => {
              const safeLev = Math.max(1, Math.min(10, Math.round(nextLev || 3)));
              const cur = profileRef.current;
              const prevPilot = cur.autoFuturesPilot;
              const preservedMarginType: 'ISOLATED' | 'CROSS' =
                prevPilot?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';
              const nextPilot: AutoFuturesPilotConfig = {
                enabled: Boolean(prevPilot?.enabled),
                maxConcurrentBots: prevPilot?.maxConcurrentBots || 2,
                capitalPerBot: prevPilot?.capitalPerBot || 300,
                leverage: safeLev,
                marginType: preservedMarginType,
                sidePreference: prevPilot?.sidePreference || 'AUTO',
                lastAutoLaunchAt: prevPilot?.lastAutoLaunchAt,
                userSetLeverage: true,
                updatedAt: Date.now(),
              };
              handleSaveProfile({
                ...cur,
                autoFuturesPilot: nextPilot,
              });
              showToast(`⚙️ Auto-Futures leverage set to ${safeLev}x ${preservedMarginType}`);
            }}
            onDeployStrategy={(draft) => {
              if (draft.targetMode && draft.targetMode !== modeRef.current) {
                handleSelectMode(draft.targetMode);
              }
              setAiBotDraft(draft);
              setModalSymbol(draft.symbol);
              setIsCreateBotOpen(true);
            }}
            onOpenCopilot={() => setIsCopilotOpen(true)}
            onToggleBotStatus={handleToggleBotStatus}
            onDeleteBot={handleDeleteBot}
            onBulkPauseBots={(ids) => handleBulkBotStatus(ids, 'PAUSED')}
            onBulkResumeBots={(ids) => handleBulkBotStatus(ids, 'RUNNING')}
            onBulkDeleteBots={handleBulkDeleteBots}
            onUpdateDailyLossProtection={handleUpdateDailyLossProtection}
            onResetDailyLosses={handleResetDailyLosses}
            onSimulateLoss={handleSimulateLoss}
            onResumeBots={handleResumeBotsFromCircuitBreaker}
            emotionalFilter={profile.emotionalFilter}
            news={news}
            onUpdateEmotionalFilter={handleUpdateEmotionalFilter}
            onCancelBotOrder={handleCancelBotOrder}
            onUpdateBotConfig={handleUpdateBotConfig}
            onQuickSellBot={handleQuickSellBot}
            onTriggerBotExecutionTick={handleTriggerBotExecutionTick}
            isAutoTradeEnabled={isAutoTradeEnabled}
            onToggleAutoTrade={() => {
              const nextVal = !isAutoTradeEnabled;
              setIsAutoTradeEnabled(nextVal);
              showToast(nextVal ? '🟢 Live Auto-Trade Engine Activated' : '⏸️ Auto-Trade Engine Paused');
            }}
            activeWallet={activeModeWallet}
            testWalletState={testWalletState}
            onToggleTestBot={(botId) => {
              const res = toggleTestWalletBot(testWalletRef.current, botId);
              if (!res.ok) {
                showToast(`🛑 [TEST WALLET] ${res.reason}`);
                return;
              }
              testWalletRef.current = res.state;
              setTestWalletState(res.state);
              storage.saveTestWalletState(res.state);
              const target = res.state.bots.find((b) => b.id === botId);
              if (target) {
                showToast(
                  target.status === 'RUNNING'
                    ? `▶️ [TEST WALLET] Started ${target.name}`
                    : `⏸️ [TEST WALLET] Paused ${target.name}`
                );
              }
            }}
            onClearTestSafetyPause={() => {
              const nextState = clearTestWalletSafetyPause(testWalletRef.current, false);
              testWalletRef.current = nextState;
              setTestWalletState(nextState);
              storage.saveTestWalletState(nextState);
              showToast('🔄 [TEST WALLET] Safety pause cleared. Start each test bot explicitly.');
            }}
            onResetTestWallet={() => {
              const res = resetIsolatedTestWallet(testWalletRef.current, { confirmed: true });
              if (!res.ok) {
                showToast(`⚠️ ${res.reason}`);
                return;
              }
              testWalletRef.current = res.nextState;
              setTestWalletState(res.nextState);
              showToast('🧪 [TEST WALLET] Backed up test history and safely reset to $100.00 ($40 / $30 / $30 Reserve).');
            }}
            onTriggerTestTick={() => {
              runBotExecutionCycle(tickersRef.current);
              showToast('⚡ Evaluated TEST WALLET tick on live Binance market data.');
            }}
            sharedStrategies={sharedStrategies}
            currentUserUid={firebaseUser?.uid}
            currentUserName={userAccount?.displayName || profile.name || 'AUVYQ Trader'}
            isAccountApproved={isAccountApproved}
            onLaunchCopiedBot={handleLaunchCopiedBot}
            onPublishBotToCopyHub={handlePublishBotToCopyHub}
            onUnpublishSharedStrategy={handleUnpublishSharedStrategy}
            onRepairRiskRewardBots={handleRepairRiskRewardBots}
            onOptimizeFuturesBots={handleOptimizeFuturesBots}
            onOptimizeAllBots={handleOptimizeAllBots}
          />
        )}

        {sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' &&
          activeTab === 'education' && (
          <EducationDashboard
            language={profile.language}
            mode={mode}
            news={news}
            tickers={tickers}
            bots={bots}
            orders={orders}
            isRefreshingNews={isNewsRefreshing}
            onRefreshNews={handleRefreshNews}
            onNavigateToBots={() => handleSelectTab('bots')}
            onDeployFromAcademy={(draft) => {
              setAiBotDraft(draft);
              setModalSymbol(draft.symbol);
              setIsCreateBotOpen(true);
            }}
          />
        )}

        {sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' &&
          activeTab === 'demo-api' && (
          <DemoApiDashboard
            demoKeys={demoKeys}
            onAddKey={handleAddDemoKey}
            onRevokeKey={handleRevokeDemoKey}
          />
        )}

        {sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' &&
          activeTab === 'history' && (
          <HistoryDashboard
            orders={orders}
            bots={bots}
            tickers={tickers}
            mode={mode}
            totalEquity={mode === 'PAPER' ? paperCombinedEquity : activeEquitySummary.totalEquity}
            realizedPnl={
              mode === 'PAPER'
                ? roundDec(paperSpotEquitySummary.realizedPnl + futuresPaperSummary.realizedPnl, 2)
                : activeEquitySummary.realizedPnl
            }
            externalPaperSettledCount={
              externalPlatforms.trades.filter(
                (t) => t.status === 'SETTLED' && (t.mode || 'PAPER') === 'PAPER'
              ).length
            }
            language={profile.language}
            onClearHistory={handleClearHistory}
            onDeleteOrder={handleDeleteSingleOrder}
            onRepairRiskRewardBots={handleRepairRiskRewardBots}
            onOptimizeAllBots={handleOptimizeAllBots}
            marketScopeFilter={historyMarketScope}
            onChangeMarketScope={setHistoryMarketScope}
            onShowToast={showToast}
            userId={firebaseUser?.uid}
            externalTrades={externalPlatforms.trades}
          />
        )}

        {sidebarSection !== 'wallet' &&
          sidebarSection !== 'mt5' &&
          sidebarSection !== 'quotex' &&
          sidebarSection !== 'pocket-option' &&
          sidebarSection !== 'profit' &&
          sidebarSection !== 'strategy-effectiveness' &&
          sidebarSection !== 'community-feed' &&
          sidebarSection !== 'tournaments' &&
          sidebarSection !== 'super-admin-users' &&
          sidebarSection !== 'super-admin-offers' &&
          sidebarSection !== 'help-support' &&
          sidebarSection !== 'ai-assistant' &&
          sidebarSection !== 'coin-scanner-bot' &&
          activeTab === 'settings' && (
          <SettingsDashboard
            profile={profile}
            exchangeKeys={exchangeKeys}
            runningBotsCount={bots.filter(b => b.status === 'RUNNING').length}
            userAccount={userAccount}
            adminUsers={adminUsers}
            auditLogs={auditLogs}
            platformConfig={platformConfig}
            wallets={wallets}
            transfers={transfers}
            initialSubTab={requestedSettingsTab}
            activeMode={mode}
            onSignOut={() => logoutAccount()}
            onSuspendAccount={() => {
              if (window.confirm('Are you sure you want to suspend your account? All running bots will be paused immediately.')) {
                const updatedBots = bots.map(b => ({ ...b, status: 'PAUSED' as const }));
                setBots(updatedBots);
                if (firebaseUser && approvedRef.current) {
                  void syncTradingBotsToFirestore(
                    firebaseUser.uid,
                    updatedBots,
                    tradingSyncTrackerRef.current
                  ).catch(() => {});
                }
                handleSaveProfile({ ...profile, serverAutoRunEnabled: false });
                showToast('🔒 Account suspended and all running bots paused.');
                logoutAccount();
              }
            }}
            onDeleteAccount={() => {
              if (window.confirm('WARNING: Deleting your account will permanently clear your trading history, exchange keys, and portfolio balance. This action cannot be undone. Proceed?')) {
                localStorage.clear();
                showToast('🗑️ Account and associated local data deleted successfully.');
                logoutAccount();
              }
            }}
            onNotify={showToast}
            onSaveProfile={handleSaveProfile}
            onSaveExchangeKeys={(keys) => {
              explicitlyClearedExchangeKeysRef.current = keys.length === 0;
              exchangeKeysRef.current = keys;
              setExchangeKeys(keys);
              storage.saveExchangeKeys(keys);
            }}
            onExchangeAccountSynced={(summary: ExchangeLiveAccountSummary) => {
              const targetMode: Mode = summary.isTestnet ? 'DEMO' : 'LIVE';
              const matchingKeys = exchangeKeysRef.current.filter(
                (k) => hasRealExchangeCredentials(k) && k.isTestnet === summary.isTestnet
              );
              const summedFromKeys = matchingKeys.reduce(
                (acc, k) => acc + (k.lastSyncedSpotUsdt || 0) + (k.lastSyncedFuturesUsdt || 0),
                0
              );
              const syncedUsdt = roundDec(
                summedFromKeys > 0 ? summedFromKeys : summary.usdtFree,
                2
              );
              if (Number.isFinite(syncedUsdt) && syncedUsdt >= 0) {
                const currentProfile = profileRef.current;
                const currentWallet = ensureModeWallet(currentProfile, targetMode);
                const updatedWallet: WalletAccount = {
                  ...currentWallet,
                  availableUsdt: syncedUsdt,
                  totalCash: roundDec(syncedUsdt + (currentWallet.reservedUsdt || 0), 2),
                  updatedAt: new Date().toISOString(),
                };
                handleSaveProfile({
                  ...currentProfile,
                  demoBalance: targetMode === 'DEMO' ? syncedUsdt : currentProfile.demoBalance,
                  liveBalance: targetMode === 'LIVE' ? syncedUsdt : currentProfile.liveBalance,
                  wallets: {
                    ...(currentProfile.wallets || {}),
                    [targetMode]: updatedWallet,
                  },
                });
              }
            }}
            onResetBalance={(amt) => {
              handleUpdateSimulatedBalance('PAPER', amt);
            }}
            onTriggerPanic={handleTriggerPanic}
            onUpdateDailyLossProtection={handleUpdateDailyLossProtection}
            onResetDailyLosses={handleResetDailyLosses}
            onSimulateLoss={handleSimulateLoss}
            onResumeBots={handleResumeBotsFromCircuitBreaker}
            telegramAlertLog={telegramAlertLog}
            onRecordTelegramLog={recordTelegramLogEntry}
            bots={bots}
            orders={orders}
            tickers={tickers}
            news={news}
            onUpdateEmotionalFilter={handleUpdateEmotionalFilter}
          />
        )}
        </Suspense>
        </ErrorBoundary>
        </div>

        {/* Footer */}
        <footer className="border-t border-slate-900 bg-slate-950 py-6 text-center text-xs text-slate-500 font-mono">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              AUVYQ Crypto Trading Bot & Demo API Engine · Built for Quantitative Traders
            </div>
            <div className="flex items-center gap-4 text-slate-400">
              <span>Real-time Socket Feed</span>
              <span>·</span>
              <span>Paper Trading Engine</span>
              <span>·</span>
              <span>AES-256 Key Encryption</span>
            </div>
          </div>
        </footer>
      </main>
      </div>

      {/* Floating AUVYQ AI Assistant Launcher */}
      {!isCopilotOpen && (
        <button
          type="button"
          onClick={() => setIsCopilotOpen(true)}
          aria-label="Open AUVYQ AI Assistant"
          className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-40 flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs shadow-xl shadow-cyan-950/50 border border-cyan-300/40 transition-transform hover:scale-105 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 animate-pulse" />
          <span>AUVYQ AI</span>
        </button>
      )}

      {/* Modals (mounted cleanly only when active to avoid idle tree reconciliation) */}
      <Suspense fallback={null}>
      {isQuickTradeOpen && (
        <QuickTradeModal
          isOpen={isQuickTradeOpen}
          onClose={() => {
            setIsQuickTradeOpen(false);
            setQuickTradeInitialSide('BUY');
          }}
          tickers={tickers}
          selectedSymbol={modalSymbol}
          initialSide={quickTradeInitialSide}
          mode={mode}
          paperBalance={getBalanceForMode(profile, mode)}
          spotHoldings={profile.spotHoldings?.[mode] ?? reconstructSpotHoldingsFromOrders(orders, bots, mode)}
          availableAssetBalance={getAvailableAssetQty(
            profile.spotHoldings?.[mode] ?? reconstructSpotHoldingsFromOrders(orders, bots, mode),
            (modalSymbol.split('/')[0] || 'BTC').toUpperCase()
          )}
          connectedExchangeName={mode === 'LIVE' ? connectedExchangeName : mode === 'DEMO' ? connectedDemoExchangeName : null}
          onOpenExchangeSettings={openExchangeSettings}
          onEnsureTicker={(tk) => {
            const updated = storage.addTicker(tk);
            tickersRef.current = updated;
            setTickers(updated);
          }}
          onExecuteTrade={handleExecuteTrade}
        />
      )}

      {isCreateBotOpen && (
        <CreateBotModal
          isOpen={isCreateBotOpen}
          onClose={() => {
            setIsCreateBotOpen(false);
            setAiBotDraft(null);
          }}
          tickers={tickers}
          selectedSymbol={modalSymbol}
          mode={mode}
          paperBalance={getBalanceForMode(profile, mode)}
          futuresPaperBalance={profile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE}
          connectedExchangeName={mode === 'LIVE' ? connectedExchangeName : mode === 'DEMO' ? connectedDemoExchangeName : null}
          onOpenExchangeSettings={openExchangeSettings}
          language={profile.language}
          initialDraft={aiBotDraft}
          existingBots={bots}
          onEnsureTicker={(tk) => {
            const updated = storage.addTicker(tk);
            tickersRef.current = updated;
            setTickers(updated);
          }}
          onCreateBot={handleCreateBot}
        />
      )}

      {isAutoSpotOpen && (
        <AutoSpotLauncherModal
          isOpen={isAutoSpotOpen}
          onClose={() => setIsAutoSpotOpen(false)}
          tickers={tickers}
          bots={bots}
          mode={mode}
          availableBalance={getBalanceForMode(profile, mode)}
          connectedExchangeName={mode === 'LIVE' ? connectedExchangeName : mode === 'DEMO' ? connectedDemoExchangeName : null}
          onOpenExchangeSettings={openExchangeSettings}
          language={profile.language}
          pilotConfig={profile.autoSpotPilot}
          onSavePilotConfig={(cfg) => {
            handleSaveProfile({
              ...profileRef.current,
              autoSpotPilot: {
                ...cfg,
                updatedAt: Date.now(),
              },
            });
          }}
          onDeployAutoBots={(deployParams) => {
            handleDeployAutoSpotBatch({
              ...deployParams,
              targetMode: mode,
            });
          }}
        />
      )}

      {isAutoFuturesOpen && (
        <AutoFuturesLauncherModal
          isOpen={isAutoFuturesOpen}
          onClose={() => setIsAutoFuturesOpen(false)}
          tickers={tickers}
          bots={bots}
          mode={mode}
          availableBalance={
            mode === 'PAPER'
              ? (profile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)
              : getBalanceForMode(profile, mode)
          }
          connectedFuturesExchangeName={
            mode === 'PAPER'
              ? 'PAPER_FUTURES_ISOLATED'
              : (findExchangeKeyForExecution(exchangeKeys, mode, 'FUTURES')?.name || null)
          }
          onOpenExchangeSettings={openExchangeSettings}
          language={profile.language}
          pilotConfig={profile.autoFuturesPilot}
          onSavePilotConfig={(cfg) => {
            handleSaveProfile({
              ...profileRef.current,
              autoFuturesPilot: {
                ...cfg,
                marginType: cfg.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
                updatedAt: Date.now(),
              },
            });
          }}
          onDeployAutoFuturesBots={(deployParams) => {
            handleDeployAutoFuturesBatch({
              ...deployParams,
              marginType: deployParams.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
              targetMode: mode,
            });
          }}
        />
      )}

      {isQuickBacktestOpen && (
        <QuickBacktestModal
          isOpen={isQuickBacktestOpen}
          onClose={() => setIsQuickBacktestOpen(false)}
          tickers={tickers}
          mode={mode}
          language={profile.language}
          onOpenCreateBot={(sym) => {
            setModalSymbol(sym);
            setIsCreateBotOpen(true);
          }}
        />
      )}

      {isCopilotOpen && (
        <GeminiCopilotModal
          isOpen={isCopilotOpen}
          onClose={() => setIsCopilotOpen(false)}
          tickers={tickers}
          bots={bots}
          orders={orders}
          mode={mode}
          activeBalance={getBalanceForMode(profile, mode)}
          futuresBalance={mode === 'PAPER' ? profile.futuresPaperBalance : undefined}
          dailyLossProtection={profile.dailyLossProtection}
          panicSwitchActive={profile.panicKillSwitchActive}
          language={profile.language}
          userId={firebaseUser?.uid}
          isCloudSyncEnabled={Boolean(firebaseUser?.uid && firebaseUser?.emailVerified)}
          initialPrompt={aiPrefillRequest}
          onApplyStrategy={(draft) => {
            setAiBotDraft(draft);
            setModalSymbol(draft.symbol);
            setIsCopilotOpen(false);
            setIsCreateBotOpen(true);
          }}
        />
      )}

      {isAddPairOpen && (
        <AddPairModal
          isOpen={isAddPairOpen}
          onClose={() => setIsAddPairOpen(false)}
          existingSymbols={tickers.map(t => t.symbol)}
          onAddPair={handleAddPair}
        />
      )}

      {/* News Detail & Strategy Recommendation Modal */}
      {selectedNewsItem && (
        <NewsDetailModal
          news={news.find((n) => n.id === selectedNewsItem.id) || selectedNewsItem}
          onClose={() => setSelectedNewsItem(null)}
          onDeployBot={handleDeployBotFromNews}
          onQuickTrade={handleQuickTradeFromNews}
          language={profile.language}
        />
      )}

      {/* Full Live News Wire Drawer */}
      {isNewsDrawerOpen && (
        <NewsDrawerModal
          isOpen={isNewsDrawerOpen}
          onClose={() => setIsNewsDrawerOpen(false)}
          news={news}
          onSelectNews={(item) => {
            setSelectedNewsItem(item);
          }}
          onRefreshNews={handleRefreshNews}
          isRefreshing={isNewsRefreshing}
          liveFeedsActive={liveNewsFeedsActive}
          language={profile.language}
        />
      )}

      {/* Referral Hub & Rewards Modal */}
      {isReferralModalOpen && (
        <ReferralDashboardModal
          isOpen={isReferralModalOpen}
          onClose={() => setIsReferralModalOpen(false)}
          profile={profile}
          language={profile.language}
          platformConfig={platformConfig}
          onUpdateProfile={(updated) => handleSaveProfile({ ...profile, ...updated })}
        />
      )}

      {showProSuiteModal && (
        <ProTradingSuiteModal onClose={() => setShowProSuiteModal(false)} />
      )}
      </Suspense>

      <OfflineIndicator />

    </div>
  );
}
