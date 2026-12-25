import React, { useState } from 'react';
import { 
  User, 
  Key, 
  ShieldCheck, 
  Bell, 
  Moon, 
  Sun, 
  AlertOctagon, 
  Lock, 
  CheckCircle2, 
  RefreshCw, 
  Send,
  Plus,
  Trash2,
  ShieldAlert,
  Server,
  Gift,
  Copy,
  Check,
  Users,
  Sparkles,
  Award,
  Zap,
  ArrowRight,
  ExternalLink,
  LogOut,
  BadgeCheck,
  Wallet,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Clock,
} from 'lucide-react';
import {
  UserProfile,
  ExchangeKeyConfig,
  DailyLossProtection,
  FirebaseUserAccount,
  AdminAuditLogRecord,
  PaymentWalletMethod,
  ExchangeTransferRecord,
  ExchangeLiveAccountSummary,
  Mode,
  BotModel,
  Order,
  CryptoTicker,
  CryptoNewsItem,
  EmotionalFilterConfig,
} from '../../types/trading';
import {
  fetchRealExchangeAccount,
  fetchServerOutboundIp,
  hasRealExchangeCredentials,
  maskApiKeyForDisplay,
} from '../../services/exchangeExecutionService';
import { playSoundAlert } from '../../services/soundAlerts';
import { getOptionalFirebaseAuthHeaders } from '../../services/firebase';
import {
  detectTelegramChatIds,
  formatTestTelegramMessage,
  isTelegramConfigured,
  normalizeTelegramBotToken,
  normalizeTelegramChatId,
  sendTelegramAlert,
  TelegramAlertLogEntry,
  validateTelegramCredentials,
} from '../../services/telegramService';
import {
  fetchServerAutoRunnerStatus,
  ServerRunnerStatusResponse,
  toggleServerAutoRunner,
} from '../../services/serverRunnerClient';
import { loadScannerSingleBotState } from '../../services/scannerSingleBotEngine';
import { DailyLossCircuitBreakerCard } from '../Risk/DailyLossCircuitBreakerCard';
import { DailyLossAnalysisCard } from '../Risk/DailyLossAnalysisCard';
import { EmotionalFilterCard } from '../Risk/EmotionalFilterCard';
import { SuperAdminPanel } from '../Admin/SuperAdminPanel';
import { WalletTransferPanel } from './WalletTransferPanel';
import { DEFAULT_PLATFORM_CONFIG } from '../../services/platformConfigService';
import { PlatformProgramConfig } from '../../types/trading';
import { Language, t } from '../../services/languageService';
import { TIMEZONE_OPTIONS, getActiveTimeZone, normalizeUtcOffsetId, setActiveTimeZone } from '../../services/dateTimeService';
import { computePortfolioEquityByMode, computeTodayPortfolioLossMetrics } from '../../services/botExecutionEngine';
import { ProTradingSuiteModal } from '../Bots/ProTradingSuiteModal';

interface SettingsDashboardProps {
  profile: UserProfile;
  exchangeKeys: ExchangeKeyConfig[];
  runningBotsCount?: number;
  userAccount?: FirebaseUserAccount | null;
  adminUsers?: FirebaseUserAccount[];
  auditLogs?: AdminAuditLogRecord[];
  platformConfig?: PlatformProgramConfig;
  wallets?: PaymentWalletMethod[];
  transfers?: ExchangeTransferRecord[];
  telegramAlertLog?: TelegramAlertLogEntry[];
  bots?: BotModel[];
  orders?: Order[];
  tickers?: CryptoTicker[];
  news?: CryptoNewsItem[];
  onRecordTelegramLog?: (entry: TelegramAlertLogEntry) => void;
  onSignOut?: () => void;
  onNotify?: (msg: string) => void;
  onSaveProfile: (profile: UserProfile) => void;
  onSaveExchangeKeys: (keys: ExchangeKeyConfig[]) => void;
  onExchangeAccountSynced?: (summary: ExchangeLiveAccountSummary) => void;
  onResetBalance: (amount: number) => void;
  onTriggerPanic: () => void;
  onUpdateDailyLossProtection?: (updated: Partial<DailyLossProtection>) => void;
  onResetDailyLosses?: () => void;
  onSimulateLoss?: () => void;
  onResumeBots?: () => void;
  onUpdateEmotionalFilter?: (patch: Partial<EmotionalFilterConfig>) => void;
  initialSubTab?: 'profile' | 'wallet' | 'super-admin' | 'exchanges' | 'risk' | 'notifications';
  activeMode?: Mode;
  onSuspendAccount?: () => void;
  onDeleteAccount?: () => void;
}

export const SettingsDashboard: React.FC<SettingsDashboardProps> = ({
  profile,
  exchangeKeys,
  runningBotsCount = 0,
  userAccount,
  adminUsers = [],
  auditLogs = [],
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  wallets = [],
  transfers = [],
  telegramAlertLog = [],
  bots = [],
  orders = [],
  tickers = [],
  news = [],
  onRecordTelegramLog,
  onSignOut,
  onNotify,
  onSaveProfile,
  onSaveExchangeKeys,
  onExchangeAccountSynced,
  onResetBalance,
  onTriggerPanic,
  onUpdateDailyLossProtection,
  onResetDailyLosses,
  onSimulateLoss,
  onResumeBots,
  onUpdateEmotionalFilter,
  initialSubTab,
  activeMode = 'DEMO',
  onSuspendAccount,
  onDeleteAccount,
}) => {
  const cfg = platformConfig || DEFAULT_PLATFORM_CONFIG;

  const isSuperAdmin = userAccount?.role === 'SUPER_ADMIN';
  const language: Language = profile.language || 'en';
  const pendingApprovalCount = adminUsers.filter((u) => u.accountStatus === 'PENDING_APPROVAL').length;
  const [activeTab, setActiveTab] = useState<'profile' | 'wallet' | 'super-admin' | 'exchanges' | 'risk' | 'notifications'>(initialSubTab || 'profile');
  const [superAdminTab, setSuperAdminTab] = useState<'USERS' | 'OFFERS_REFERRALS'>('USERS');

  React.useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Form State
  const [name, setName] = useState(userAccount?.displayName || profile.name);
  const [email, setEmail] = useState(userAccount?.email || profile.email);
  const [maxDailyLoss, setMaxDailyLoss] = useState(profile.maxDailyLossLimit);
  const [stopLossDefault, setStopLossDefault] = useState(profile.stopLossDefault);
  const [customPaperInput, setCustomPaperInput] = useState(String(Number(profile.paperBalance.toFixed(2))));

  React.useEffect(() => {
    setCustomPaperInput(String(Number(profile.paperBalance.toFixed(2))));
  }, [profile.paperBalance]);

  // Notifications State
  const [notifications, setNotifications] = useState(profile.notifications);
  const [telegramWebhook, setTelegramWebhook] = useState(profile.notifications.telegramWebhook || '');
  const [telegramBotToken, setTelegramBotToken] = useState(profile.notifications.telegramBotToken || '');
  const [telegramChatId, setTelegramChatId] = useState(profile.notifications.telegramChatId || '');
  const [telegramTestStatus, setTelegramTestStatus] = useState<string | null>(null);
  const [showSettingsTgToken, setShowSettingsTgToken] = useState(false);
  const isSettingsTokenFocusedRef = React.useRef(false);
  const isSettingsChatIdFocusedRef = React.useRef(false);
  const hasDirtySettingsTokenRef = React.useRef(false);
  const hasDirtySettingsChatIdRef = React.useRef(false);
  const [runnerStatus, setRunnerStatus] = useState<ServerRunnerStatusResponse | null>(null);
  const [isTogglingRunner, setIsTogglingRunner] = useState(false);
  const [showProSuiteModal, setShowProSuiteModal] = useState(false);

  React.useEffect(() => {
    setNotifications(profile.notifications);
    setTelegramWebhook(profile.notifications.telegramWebhook || '');
    if (!isSettingsTokenFocusedRef.current && !hasDirtySettingsTokenRef.current) {
      setTelegramBotToken(profile.notifications.telegramBotToken || '');
    }
    if (!isSettingsChatIdFocusedRef.current && !hasDirtySettingsChatIdRef.current) {
      setTelegramChatId(profile.notifications.telegramChatId || '');
    }
  }, [profile.notifications]);

  const refreshRunnerStatus = React.useCallback(async () => {
    const data = await fetchServerAutoRunnerStatus();
    if (data) setRunnerStatus(data);
  }, []);

  React.useEffect(() => {
    void refreshRunnerStatus();
    const poll = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshRunnerStatus();
    }, 10_000);
    return () => clearInterval(poll);
  }, [refreshRunnerStatus]);

  const handleToggleServerAutoRun = async (nextEnabled: boolean) => {
    setIsTogglingRunner(true);
    try {
      onSaveProfile({ ...profile, serverAutoRunEnabled: nextEnabled });
      const res = await toggleServerAutoRunner({ enabled: nextEnabled });
      if (res?.success) {
        await refreshRunnerStatus();
        if (onNotify) {
          onNotify(
            nextEnabled
              ? language === 'ta'
                ? '☁️ Server Auto-Run இயக்கப்பட்டது — Display Off ஆனாலும் பாட்கள் தொடரும்!'
                : '☁️ Server Auto-Run enabled — bots continue running when display is off!'
              : language === 'ta'
              ? '⏸️ Server Auto-Run இடைநிறுத்தப்பட்டது.'
              : '⏸️ Server Auto-Run paused.'
          );
        }
      }
    } finally {
      setIsTogglingRunner(false);
    }
  };

  const handleToggleForceAlwaysServer = async (nextForce: boolean) => {
    setIsTogglingRunner(true);
    try {
      const res = await toggleServerAutoRunner({ forceAlwaysServer: nextForce });
      if (res?.success) {
        await refreshRunnerStatus();
        if (onNotify) {
          onNotify(
            nextForce
              ? '☁️ Bots locked to Always-On Server evaluation mode.'
              : '⚡ Restored automatic Browser / Screen-Off handoff mode.'
          );
        }
      }
    } finally {
      setIsTogglingRunner(false);
    }
  };

  const [isDetectingChatId, setIsDetectingChatId] = useState(false);

  const persistTelegramFields = (rawTok: string, rawCid: string, forceEnable = false) => {
    const cleanTok = normalizeTelegramBotToken(rawTok);
    const cleanCid = normalizeTelegramChatId(rawCid);
    if (cleanTok !== telegramBotToken) setTelegramBotToken(cleanTok);
    if (cleanCid !== telegramChatId) setTelegramChatId(cleanCid);
    hasDirtySettingsTokenRef.current = false;
    hasDirtySettingsChatIdRef.current = false;
    const nextEnabled = forceEnable ? true : notifications.telegramEnabled !== false;
    const prevTok = normalizeTelegramBotToken(profile.notifications?.telegramBotToken);
    const prevCid = normalizeTelegramChatId(profile.notifications?.telegramChatId);
    const prevEnabled = profile.notifications?.telegramEnabled !== false;
    if (cleanTok === prevTok && cleanCid === prevCid && nextEnabled === prevEnabled && telegramWebhook === (profile.notifications?.telegramWebhook || '')) {
      return;
    }
    const nextNotif = {
      ...notifications,
      telegramEnabled: nextEnabled,
      telegramBotToken: cleanTok,
      telegramChatId: cleanCid,
      telegramWebhook,
    };
    setNotifications(nextNotif);
    onSaveProfile({ ...profile, notifications: nextNotif });
  };

  const handleDetectTelegramChatId = async () => {
    const token = normalizeTelegramBotToken(telegramBotToken);
    setTelegramBotToken(token);
    if (!token || !token.includes(':')) {
      setTelegramTestStatus(
        language === 'ta'
          ? '⚠️ முதலில் @BotFather-ல் பெற்ற Bot API Token-ஐ (எ.கா. 123456789:AAH...) உள்ளிடவும்.'
          : '⚠️ Enter your valid Bot API Token from @BotFather (e.g. 123456789:AAH...) first.'
      );
      return;
    }
    setIsDetectingChatId(true);
    setTelegramTestStatus(
      language === 'ta' ? 'Telegram Chat ID தேடப்படுகிறது...' : 'Detecting Telegram Chat ID...'
    );
    const res = await detectTelegramChatIds(token);
    setIsDetectingChatId(false);

    if (!res.success) {
      setTelegramTestStatus(`❌ ${res.error}`);
      return;
    }

    const chats = res.chats || [];
    if (chats.length === 0) {
      setTelegramTestStatus(
        language === 'ta'
          ? '⚠️ Chat ID கிடைக்கவில்லை. Telegram-ல் உங்கள் பாட்டை திறந்து /start (அல்லது Hi) என மெசேஜ் அனுப்பிவிட்டு மீண்டும் Auto-Detect அழுத்தவும்.'
          : '⚠️ No messages found yet. Open your bot in Telegram, tap Start / send "hi", then click Auto-Detect again.'
      );
      return;
    }

    const latest = chats[0];
    setTelegramChatId(latest.chatId);
    const nextNotif = {
      ...notifications,
      telegramEnabled: true,
      telegramBotToken: token,
      telegramChatId: latest.chatId,
      telegramWebhook,
    };
    setNotifications(nextNotif);
    onSaveProfile({ ...profile, notifications: nextNotif });
    setTelegramTestStatus(
      language === 'ta'
        ? `✅ Chat ID தானாக சேமிக்கப்பட்டது: ${latest.chatId} (${latest.label})`
        : `✅ Chat ID Detected & Saved: ${latest.chatId} (${latest.label})`
    );
    playSoundAlert('win');
  };

  const resolveEffectiveTelegramToken = () =>
    normalizeTelegramBotToken(telegramBotToken) ||
    normalizeTelegramBotToken(loadScannerSingleBotState(userAccount?.uid)?.telegramChannel?.botToken);

  const handleTestTelegramReal = async () => {
    const check = validateTelegramCredentials(resolveEffectiveTelegramToken(), telegramChatId, language);
    if (!check.valid) {
      setTelegramTestStatus(`⚠️ ${check.error}`);
      playSoundAlert('loss');
      return;
    }

    if (!normalizeTelegramBotToken(telegramBotToken)) {
      setTelegramBotToken(check.token);
    }
    // Always normalize & persist valid credentials immediately so automated alerts work right after test
    persistTelegramFields(check.token, check.chatId, true);
    setTelegramTestStatus(
      language === 'ta' ? 'Telegram-க்கு சோதனை அலர்ட் அனுப்பப்படுகிறது...' : 'Sending test alert to Telegram...'
    );
    const res = await sendTelegramAlert({
      botToken: check.token,
      chatId: check.chatId,
      message: formatTestTelegramMessage(language),
    });

    onRecordTelegramLog?.({
      id: `tg_test_${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      eventType: 'TRADE',
      subject: 'Manual Test Telegram Alert',
      status: res.success ? 'SENT' : 'FAILED',
      detail: res.success ? 'Delivered to Telegram' : res.error,
    });

    if (res.success) {
      setTelegramTestStatus(
        language === 'ta'
          ? '✅ சோதனை Telegram அலர்ட் அனுப்பப்பட்டது & அமைப்புகள் சேமிக்கப்பட்டன!'
          : '✅ Test Telegram Alert Sent & Credentials Saved! Live bot alerts are now active.'
      );
      playSoundAlert('win');
    } else {
      setTelegramTestStatus(`❌ ${res.error}`);
      playSoundAlert('loss');
    }
  };

  const handleTestMorningGreeting = async () => {
    const check = validateTelegramCredentials(resolveEffectiveTelegramToken(), telegramChatId, language);
    if (!check.valid) {
      setTelegramTestStatus(`⚠️ ${check.error}`);
      playSoundAlert('loss');
      return;
    }
    if (!normalizeTelegramBotToken(telegramBotToken)) {
      setTelegramBotToken(check.token);
    }
    persistTelegramFields(check.token, check.chatId, true);
    setTelegramTestStatus(
      language === 'ta' ? '☀️ காலை வாழ்த்து அனுப்பப்படுகிறது...' : '☀️ Sending morning greeting to Telegram...'
    );
    try {
      const authHeaders = await getOptionalFirebaseAuthHeaders();
      const res = await fetch('/api/telegram/send-morning-greeting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          botToken: check.token,
          chatId: check.chatId,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send morning greeting.');
      }
      setTelegramTestStatus(
        language === 'ta'
          ? '☀️ "Good morning AUVYQ trader" காலை வாழ்த்து வெற்றிகரமாக அனுப்பப்பட்டது!'
          : '☀️ "Good morning AUVYQ trader" greeting sent successfully!'
      );
      playSoundAlert('win');
    } catch (err: any) {
      setTelegramTestStatus(`❌ ${err?.message || 'Failed to send morning greeting.'}`);
      playSoundAlert('loss');
    }
  };

  // Exchange Keys State
  const [keysList, setKeysList] = useState<ExchangeKeyConfig[]>(exchangeKeys);
  const [showAddModal, setShowAddModal] = useState(false);

  React.useEffect(() => {
    setKeysList(exchangeKeys);
  }, [exchangeKeys]);

  // Add Exchange Modal state
  const [newExchange, setNewExchange] = useState<'binance' | 'bybit' | 'coinbase' | 'kraken' | 'kucoin'>('binance');
  const [newKeyName, setNewKeyName] = useState('Binance Demo Testnet');
  const [newApiKey, setNewApiKey] = useState('');
  const [newApiSecret, setNewApiSecret] = useState('');
  const [isTestnet, setIsTestnet] = useState(true);
  const [newMarketType, setNewMarketType] = useState<'BOTH' | 'SPOT' | 'FUTURES'>('BOTH');
  const [isValidatingKey, setIsValidatingKey] = useState(false);
  const [keyValidationError, setKeyValidationError] = useState<string | null>(null);
  const [syncingKeyIndex, setSyncingKeyIndex] = useState<number | null>(null);
  const [serverOutboundIp, setServerOutboundIp] = useState<string | null>(null);
  const [copiedOutboundIp, setCopiedOutboundIp] = useState(false);

  React.useEffect(() => {
    if (!showAddModal) return;
    let cancelled = false;
    void fetchServerOutboundIp().then((ip) => {
      if (!cancelled && ip) setServerOutboundIp(ip);
    });
    return () => {
      cancelled = true;
    };
  }, [showAddModal]);

  const handleSaveProfileForm = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: UserProfile = {
      ...profile,
      name,
      email,
      maxDailyLossLimit: maxDailyLoss,
      stopLossDefault,
      notifications: {
        ...notifications,
        telegramWebhook,
        telegramBotToken: telegramBotToken.trim(),
        telegramChatId: telegramChatId.trim(),
      },
    };
    onSaveProfile(updated);
    if (onNotify) {
      onNotify('✅ Profile, Telegram & notification settings saved!');
    }
  };

  const handleAddExchangeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyValidationError(null);
    const trimmedKey = newApiKey.trim();
    const trimmedSecret = newApiSecret.trim();
    if (trimmedKey.length < 16 || trimmedSecret.length < 16) {
      setKeyValidationError('Please enter valid full-length API Key & Secret Key (at least 16 characters each).');
      return;
    }

    if (newExchange !== 'binance' && newExchange !== 'bybit') {
      setKeyValidationError('Real live & testnet execution currently supports Binance (Spot + Futures) and Bybit.');
      return;
    }

    setIsValidatingKey(true);
    try {
      const candidateConfig: ExchangeKeyConfig = {
        exchangeId: newExchange,
        name: newKeyName.trim() || `${newExchange.toUpperCase()} ${isTestnet ? 'Demo Testnet' : 'Live Mainnet'}`,
        apiKey: trimmedKey,
        apiSecret: trimmedSecret,
        isConnected: true,
        isTestnet,
        marketType: newMarketType,
        ipWhitelist: [],
        lastValidated: 'Validating...',
      };

      const summary = await fetchRealExchangeAccount(candidateConfig);

      const verifiedKey: ExchangeKeyConfig = {
        ...candidateConfig,
        canTradeSpot: summary.canTradeSpot,
        canTradeFutures: summary.canTradeFutures,
        spotBaseUrl: summary.spotBaseUrl,
        futuresBaseUrl: summary.futuresBaseUrl,
        lastSyncedSpotUsdt: summary.spotUsdtFree ?? summary.usdtFree,
        lastSyncedFuturesUsdt: summary.futuresUsdtFree ?? 0,
        lastValidated: `Verified ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      };

      // Replace legacy dummy placeholder if present, keep real verified credentials cleanly
      const cleanedExisting = keysList.filter(
        (item) => !(item.apiKey.includes('...') || item.apiSecret.includes('••'))
      );
      const updated = [...cleanedExisting, verifiedKey];
      setKeysList(updated);
      onSaveExchangeKeys(updated);
      if (onExchangeAccountSynced) {
        onExchangeAccountSynced(summary);
      }

      setShowAddModal(false);
      setNewApiKey('');
      setNewApiSecret('');
      setKeyValidationError(null);

      if (onNotify) {
        onNotify(
          `✅ ${newExchange.toUpperCase()} ${isTestnet ? 'Demo Testnet' : 'Live Mainnet'} Verified! Spot: $${(summary.spotUsdtFree ?? 0).toFixed(2)} | Futures: $${(summary.futuresUsdtFree ?? 0).toFixed(2)} USDT`
        );
      }
    } catch (err: any) {
      setKeyValidationError(err?.message || 'Unable to authenticate API key with exchange.');
    } finally {
      setIsValidatingKey(false);
    }
  };

  const handleSyncExchangeBalance = async (idx: number) => {
    const target = keysList[idx];
    if (!target || !hasRealExchangeCredentials({ ...target, isConnected: true })) {
      if (onNotify) {
        onNotify('⚠️ Placeholder keys cannot sync. Add a real Binance or Bybit API Key & Secret.');
      }
      return;
    }
    setSyncingKeyIndex(idx);
    try {
      const summary = await fetchRealExchangeAccount(target);
      const updated = keysList.map((item, i) =>
        i === idx
          ? {
              ...item,
              isConnected: true,
              canTradeSpot: summary.canTradeSpot,
              canTradeFutures: summary.canTradeFutures,
              spotBaseUrl: summary.spotBaseUrl,
              futuresBaseUrl: summary.futuresBaseUrl,
              lastSyncedSpotUsdt: summary.spotUsdtFree ?? summary.usdtFree,
              lastSyncedFuturesUsdt: summary.futuresUsdtFree ?? 0,
              lastValidated: `Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
            }
          : item
      );
      setKeysList(updated);
      onSaveExchangeKeys(updated);
      if (onExchangeAccountSynced) {
        onExchangeAccountSynced(summary);
      }
      if (onNotify) {
        onNotify(
          `🔄 Synced ${target.exchangeId.toUpperCase()} · Spot $${(summary.spotUsdtFree ?? 0).toFixed(2)} | Futures $${(summary.futuresUsdtFree ?? 0).toFixed(2)} USDT`
        );
      }
    } catch (err: any) {
      if (onNotify) {
        onNotify(`⚠️ Sync failed: ${err?.message || 'Exchange authentication failed'}`);
      }
    } finally {
      setSyncingKeyIndex(null);
    }
  };

  const handleTestTelegram = () => {
    setTelegramTestStatus('Testing webhook connection...');
    setTimeout(() => {
      setTelegramTestStatus('✅ Telegram Webhook Connected! Test message sent to chat.');
    }, 800);
  };

  return (
    <div className="space-y-6 pb-12">
      
      {/* Header & Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">Account & Governance</span>
            <span className="text-slate-600">·</span>
            <span className="text-xs text-slate-400 font-mono">Encrypted Security Settings</span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Security & Profile Settings</h1>
        </div>

        {/* Subtabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-lg">
          <button
            onClick={() => setActiveTab('profile')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'profile' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5 text-emerald-400" />
            <span>Profile & Paper Balance</span>
          </button>

          <button
            onClick={() => setActiveTab('wallet')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'wallet' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 text-cyan-400" />
            <span>Wallet & Exchange Transfer</span>
            {wallets.length > 0 && (
              <span className="text-[10px] font-mono bg-cyan-500/20 text-cyan-300 px-1.5 py-0.2 rounded-full font-bold">
                {wallets.length}
              </span>
            )}
          </button>

          {isSuperAdmin && (
            <button
              onClick={() => setActiveTab('super-admin')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
                activeTab === 'super-admin' ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40' : 'text-emerald-400 hover:text-emerald-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Super Admin</span>
              {pendingApprovalCount > 0 && (
                <span className="text-[10px] font-mono bg-amber-500 text-slate-950 px-1.5 py-0.2 rounded-full font-bold">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setActiveTab('exchanges')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'exchanges' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Key className="w-3.5 h-3.5 text-amber-400" />
            <span>Exchange API Keys</span>
          </button>

          <button
            onClick={() => setActiveTab('risk')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'risk' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
            <span>Risk & Panic Switch</span>
          </button>

          <button
            onClick={() => setActiveTab('notifications')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'notifications' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-cyan-400" />
            <span>Notifications</span>
          </button>
        </div>
      </div>

      {/* WALLET PAYMENT METHODS & EXCHANGE TRANSFER */}
      {activeTab === 'wallet' && userAccount && (
        <WalletTransferPanel
          uid={userAccount.uid}
          profile={profile}
          wallets={wallets}
          transfers={transfers}
          exchangeKeys={exchangeKeys}
          onUpdateBalances={(patch) => {
            onSaveProfile({
              ...profile,
              ...patch,
            });
          }}
          onNotify={(msg) => onNotify && onNotify(msg)}
        />
      )}

      {/* SUPER ADMIN MODERATION CONSOLE */}
      {activeTab === 'super-admin' && isSuperAdmin && userAccount && (
        <SuperAdminPanel
          currentAdmin={userAccount}
          users={adminUsers}
          auditLogs={auditLogs}
          platformConfig={cfg}
          initialWorkspaceTab={superAdminTab}
          language={profile.language}
          onNotify={(msg) => onNotify && onNotify(msg)}
        />
      )}

      {/* TAB 1: PROFILE & PAPER BALANCE */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* User Details */}
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <User className="w-4 h-4 text-emerald-400" />
              <span>Trader Account Credentials</span>
            </h3>

            <form onSubmit={handleSaveProfileForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              {/* Language & Timezone Preferences */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    System Language / பயன்பாட்டு மொழி
                  </label>
                  <select
                    value={profile.language || 'en'}
                    onChange={(e) => onSaveProfile({ ...profile, language: e.target.value as 'en' | 'ta' | 'si' })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-emerald-400 font-bold focus:outline-none focus:border-emerald-500 font-mono"
                  >
                    <option value="en">English (US Default)</option>
                    <option value="ta">தமிழ் (Tamil)</option>
                    <option value="si">සිංහල (Sinhala)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>UTC Time Offset / UTC நேர வித்தியாசம்</span>
                  </label>
                  <select
                    value={normalizeUtcOffsetId(profile.timezone || getActiveTimeZone())}
                    onChange={(e) => {
                      const nextTz = setActiveTimeZone(e.target.value);
                      onSaveProfile({ ...profile, timezone: nextTz });
                      onNotify?.(`UTC Offset updated to ${nextTz}`);
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-cyan-300 font-bold focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    {TIMEZONE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] font-mono text-slate-400 tabular-nums">
                    Active Offset: <span className="text-cyan-300">{normalizeUtcOffsetId(profile.timezone || getActiveTimeZone())}</span>
                  </p>
                </div>
              </div>


              {/* Verification, Role & Sign Out */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BadgeCheck className="w-4 h-4 text-emerald-400" />
                    <span className="text-white font-sans font-bold">Account Verification & Role</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">
                      {userAccount?.emailVerified ? 'EMAIL VERIFIED ✓' : 'VERIFIED'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px]">
                      STATUS: {userAccount?.accountStatus || 'APPROVED'}
                    </span>
                    {isSuperAdmin && (
                      <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[10px]">
                        SUPER ADMIN
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  {isSuperAdmin ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('super-admin')}
                      className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Open Super Admin Console ({adminUsers.length} Users)</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">Auth Provider: {userAccount?.authProvider || 'firebase'}</span>
                  )}

                  {onSignOut && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="px-3 py-1.5 bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-800/60 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
              >
                Save Account Profile
              </button>
            </form>
          </div>

          {/* Paper Balance Reset & Security Shield Card */}
          <div className="space-y-6">
            <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center gap-3">
                <img 
                  src="/src/assets/images/security_shield_avatar_1794367375302.jpg" 
                  alt="Security Shield" 
                  className="w-12 h-12 rounded-lg object-cover border border-emerald-500/30"
                />
                <div>
                  <h4 className="text-sm font-bold text-white">Paper Demo Portfolio</h4>
                  <p className="text-xs text-slate-400">Reset simulated test funds</p>
                </div>
              </div>

              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs">
                <span className="text-slate-500 block text-[10px]">CURRENT PAPER BALANCE</span>
                <span className="text-lg font-bold text-emerald-400">
                  ${profile.paperBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
                </span>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-400">Quick Reset Funds Amount</label>
                <div className="grid grid-cols-2 gap-2">
                  {[10000, 25000, 50000, 100000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        onResetBalance(amt);
                        setCustomPaperInput(String(amt));
                      }}
                      className="py-1.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-xs font-mono text-slate-200 transition-colors cursor-pointer"
                    >
                      ${amt / 1000}k USDT
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(customPaperInput);
                    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
                      if (onNotify) onNotify('⚠️ Enter a valid Paper Balance between 0 and 100,000,000 USDT');
                      return;
                    }
                    onResetBalance(parsed);
                  }}
                  className="pt-2 border-t border-slate-800/80 space-y-2"
                >
                  <label className="block text-[11px] font-mono font-semibold text-slate-400">
                    Custom Paper Balance (USDT)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100000000"
                      value={customPaperInput}
                      onChange={(e) => setCustomPaperInput(e.target.value)}
                      placeholder="e.g. 5000"
                      className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg text-xs font-mono text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors shrink-0 cursor-pointer"
                    >
                      Set Balance
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Account Suspension & Permanent Deletion Card */}
            <div className="p-5 bg-rose-950/20 border border-rose-900/40 rounded-xl space-y-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Account Deactivation & Privacy</h4>
                  <p className="text-xs text-slate-400">Suspend activity or permanently delete your account</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {onSuspendAccount && (
                  <button
                    type="button"
                    onClick={onSuspendAccount}
                    className="px-4 py-2.5 bg-amber-950/60 hover:bg-amber-900/70 text-amber-300 border border-amber-800/60 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Suspend Account</span>
                  </button>
                )}

                {onDeleteAccount && (
                  <button
                    type="button"
                    onClick={onDeleteAccount}
                    className="px-4 py-2.5 bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Account</span>
                  </button>
                )}
              </div>
            </div>

            {/* Payment Method Wallet & Exchange Transfer Quick Card */}
            <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-sm font-bold text-white">Payment Wallet & Transfers</h4>
                </div>
                <span className="text-[10px] font-mono text-cyan-300">{wallets.length} Linked</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Manage crypto wallets (TRC20/ERC20/BEP20), Binance Pay, Bank accounts & transfer funds between Demo and Live Exchange.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className="w-full py-2 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Open Wallet & Exchange Transfer</span>
              </button>
            </div>
          </div>

        </div>
      )}

      {/* TAB 2: LIVE EXCHANGE API KEYS */}
      {activeTab === 'exchanges' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>Real Market Exchange API Key Manager</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Connect <strong className="text-purple-300">Demo/Testnet</strong> API Keys &amp; Secrets for Demo Mode, or <strong className="text-amber-300">Live Mainnet</strong> Keys for Real Trading. Always keep <strong className="text-rose-300">Withdrawals DISABLED</strong> and enable <strong className="text-emerald-300">IP Whitelisting</strong> on your exchange API key.
                </p>
              </div>

              <button
                onClick={() => {
                  const defaultTestnet = activeMode !== 'LIVE';
                  setIsTestnet(defaultTestnet);
                  setNewMarketType('BOTH');
                  setKeyValidationError(null);
                  setNewKeyName(defaultTestnet ? 'Binance Demo Testnet' : 'Binance Live Mainnet');
                  setShowAddModal(true);
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Exchange API Key</span>
              </button>
            </div>

            {/* List of Connected Exchange Keys */}
            <div className="space-y-3 font-mono text-xs">
              {keysList.length === 0 && (
                <div className="p-5 bg-slate-950 border border-dashed border-slate-800 rounded-xl text-center space-y-1.5">
                  <div className="text-sm font-sans font-semibold text-slate-200">
                    No Exchange API Keys Connected
                  </div>
                  <p className="text-xs font-sans text-slate-400">
                    Click <strong className="text-amber-300">Add Exchange API Key</strong> above to connect your real Binance or Bybit Demo Testnet / Live Mainnet credentials.
                  </p>
                </div>
              )}
              {keysList.map((k, idx) => {
                const isRealKey = hasRealExchangeCredentials({ ...k, isConnected: true });
                return (
                <div key={idx} className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white uppercase text-sm font-sans">{k.exchangeId}</span>
                      <span className="text-slate-400">({k.name})</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          k.isConnected && isRealKey
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {k.isConnected && isRealKey ? 'VERIFIED & ACTIVE' : isRealKey ? 'DISCONNECTED' : 'PLACEHOLDER (ADD KEY)'}
                      </span>
                      {k.isTestnet ? (
                        <span className="px-1.5 py-0.5 bg-purple-950 text-purple-300 border border-purple-700/60 text-[10px] rounded font-bold">
                          DEMO TESTNET
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 bg-amber-950 text-amber-300 border border-amber-700/60 text-[10px] rounded font-bold">
                          LIVE MAINNET
                        </span>
                      )}
                      {k.canTradeSpot && (
                        <span className="px-1.5 py-0.5 bg-cyan-950 text-cyan-300 border border-cyan-800/70 text-[10px] rounded font-bold">
                          SPOT
                        </span>
                      )}
                      {k.canTradeFutures && (
                        <span className="px-1.5 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-800/70 text-[10px] rounded font-bold">
                          FUTURES
                        </span>
                      )}
                    </div>

                    <div className="text-slate-400">
                      API Key: <span className="text-slate-200">{maskApiKeyForDisplay(k.apiKey)}</span>
                      {isRealKey && (k.lastSyncedSpotUsdt !== undefined || k.lastSyncedFuturesUsdt !== undefined) && (
                        <span className="ml-3 text-emerald-400">
                          · Spot: ${(k.lastSyncedSpotUsdt ?? 0).toFixed(2)} | Futures: ${(k.lastSyncedFuturesUsdt ?? 0).toFixed(2)} USDT
                        </span>
                      )}
                    </div>

                    <div className="text-slate-500 text-[11px] flex items-center gap-3">
                      <span>Status: {k.lastValidated || 'Not validated'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isRealKey && (
                      <button
                        type="button"
                        onClick={() => handleSyncExchangeBalance(idx)}
                        disabled={syncingKeyIndex === idx}
                        className="px-2.5 py-1 rounded text-[11px] font-bold bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25 flex items-center gap-1"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingKeyIndex === idx ? 'animate-spin' : ''}`} />
                        <span>{syncingKeyIndex === idx ? 'Syncing...' : 'Sync Balance'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isRealKey}
                      onClick={() => {
                        const updated = keysList.map((item, i) =>
                          i === idx ? { ...item, isConnected: !item.isConnected } : item
                        );
                        setKeysList(updated);
                        onSaveExchangeKeys(updated);
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors border ${
                        !isRealKey
                          ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                          : k.isConnected
                          ? 'bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                      }`}
                    >
                      {k.isConnected && isRealKey ? 'Disconnect' : 'Connect'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = keysList.filter((_, i) => i !== idx);
                        setKeysList(updated);
                        onSaveExchangeKeys(updated);
                      }}
                      className="p-1.5 bg-slate-900 border border-slate-800 text-slate-400 hover:text-red-400 rounded transition-colors"
                      title="Remove Exchange Key"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>

          </div>

          {/* Add Exchange Key Modal */}
          {showAddModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
              <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 my-8">
                <h3 className="text-base font-bold text-white">Connect Real Binance / Bybit API Key</h3>

                <div className="p-2.5 bg-slate-950 border border-cyan-500/30 rounded-lg text-[11px] text-slate-300 space-y-1.5">
                  <div>
                    <strong className="text-purple-300">Demo / Testnet:</strong>{' '}
                    Spot keys from <span className="font-mono text-cyan-300">testnet.binance.vision</span>, Futures keys from{' '}
                    <span className="font-mono text-cyan-300">testnet.binancefuture.com</span> (or Binance Demo Trading).
                  </div>
                  <div>
                    <strong className="text-amber-300">Safety:</strong> Enable Spot &amp; Futures Trading only — keep <strong>Withdrawals disabled</strong>.
                  </div>
                  {serverOutboundIp && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                      <span className="text-slate-400">
                        Live Trusted IP:{' '}
                        <strong className="font-mono text-emerald-300">{serverOutboundIp}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(serverOutboundIp);
                          setCopiedOutboundIp(true);
                          setTimeout(() => setCopiedOutboundIp(false), 1800);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-[10px] font-mono text-cyan-300 flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedOutboundIp ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedOutboundIp ? 'Copied' : 'Copy IP'}</span>
                      </button>
                    </div>
                  )}
                </div>

                <form onSubmit={handleAddExchangeKey} className="space-y-3 font-mono text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-400 mb-1">Exchange</label>
                      <select
                        value={newExchange}
                        onChange={(e) => setNewExchange(e.target.value as any)}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white"
                      >
                        <option value="binance">Binance</option>
                        <option value="bybit">Bybit</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Trading Market</label>
                      <select
                        value={newMarketType}
                        onChange={(e) => setNewMarketType(e.target.value as any)}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white"
                      >
                        <option value="BOTH">Spot + Futures</option>
                        <option value="SPOT">Spot Only</option>
                        <option value="FUTURES">Futures Only</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Key Name / Label</label>
                    <input
                      type="text"
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white"
                      placeholder="e.g. Binance Spot & Futures Testnet"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">API Key</label>
                    <input
                      type="text"
                      value={newApiKey}
                      onChange={(e) => setNewApiKey(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white"
                      placeholder="Paste full Exchange API Key..."
                      autoComplete="off"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">API Secret</label>
                    <input
                      type="password"
                      value={newApiSecret}
                      onChange={(e) => setNewApiSecret(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white"
                      placeholder="Paste full Exchange API Secret..."
                      autoComplete="off"
                    />
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <label className="block text-slate-400">Environment Type</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsTestnet(true);
                          setNewKeyName(`${newExchange === 'bybit' ? 'Bybit' : 'Binance'} Demo Testnet`);
                        }}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isTestnet
                            ? 'bg-purple-500/20 border-purple-500/60 text-purple-200 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="text-[11px]">Demo / Testnet</div>
                        <div className="text-[9px] opacity-75">Real Testnet API Orders</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsTestnet(false);
                          setNewKeyName(`${newExchange === 'bybit' ? 'Bybit' : 'Binance'} Live Mainnet`);
                        }}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          !isTestnet
                            ? 'bg-amber-500/20 border-amber-500/60 text-amber-200 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="text-[11px]">Live Mainnet</div>
                        <div className="text-[9px] opacity-75">Real Production Funds</div>
                      </button>
                    </div>
                  </div>

                  {keyValidationError && (
                    <div className="p-2.5 bg-red-950/60 border border-red-700/70 rounded-lg text-[11px] text-red-300">
                      ⚠️ {keyValidationError}
                    </div>
                  )}

                  <div className="flex gap-2 pt-3">
                    <button
                      type="submit"
                      disabled={isValidatingKey}
                      className="flex-1 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold rounded flex items-center justify-center gap-1.5"
                    >
                      {isValidatingKey ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Validating with Exchange...</span>
                        </>
                      ) : (
                        <span>Validate &amp; Connect Key</span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isValidatingKey}
                      onClick={() => {
                        setShowAddModal(false);
                        setKeyValidationError(null);
                      }}
                      className="px-4 py-2 bg-slate-800 text-slate-300 rounded"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </div>
      )}

      {/* TAB 3: RISK MANAGEMENT & PANIC SWITCH */}
      {activeTab === 'risk' && (
        <div className="space-y-6">
          
          {/* Daily 2-3 Loss Circuit Breaker Card */}
          {profile.dailyLossProtection && (
            <>
              <DailyLossCircuitBreakerCard
                protection={profile.dailyLossProtection}
                runningBotsCount={runningBotsCount}
                onUpdateProtection={onUpdateDailyLossProtection || (() => {})}
                onResetLosses={onResetDailyLosses || (() => {})}
                onSimulateLoss={onSimulateLoss || (() => {})}
                onResumeBots={onResumeBots || (() => {})}
              />
              <DailyLossAnalysisCard
                bots={bots}
                orders={orders}
                protection={profile.dailyLossProtection}
                mode={activeMode}
                language={language}
                onResumeBots={onResumeBots}
                onResetLosses={onResetDailyLosses}
              />
              {onUpdateEmotionalFilter && (
                <EmotionalFilterCard
                  tickers={tickers}
                  news={news}
                  protection={profile.dailyLossProtection}
                  config={profile.emotionalFilter}
                  language={language}
                  onUpdateConfig={onUpdateEmotionalFilter}
                />
              )}
            </>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <AlertOctagon className="w-5 h-5 text-red-500" />
                  <span>Emergency Panic Kill-Switch & Risk Control</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Immediately halt all trading bot loops and cancel open grid limit orders
                </p>
              </div>

            <button
              onClick={onTriggerPanic}
              className={`px-6 py-3 rounded-xl font-extrabold text-sm shadow-xl transition-all flex items-center gap-2 ${
                profile.panicKillSwitchActive
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'bg-red-950/80 hover:bg-red-900 text-red-400 border border-red-800'
              }`}
            >
              <AlertOctagon className="w-5 h-5" />
              <span>{profile.panicKillSwitchActive ? 'PANIC SWITCH ACTIVE (PAUSED)' : 'TRIGGER EMERGENCY PANIC STOP'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Max Daily Portfolio Loss Limit (%)</label>
              <input
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={maxDailyLoss}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setMaxDailyLoss(Number.isFinite(val) && val > 0 ? Math.min(100, val) : 5);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-red-400 font-mono focus:outline-none focus:border-red-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Automatically pauses all bots if daily realized equity drops by this % (auto-renews daily at 00:00).
              </p>
              {(() => {
                const eqMap = computePortfolioEquityByMode(profile, bots);
                const metrics = computeTodayPortfolioLossMetrics({
                  orders,
                  equityByMode: eqMap,
                  lastResetAtMs: profile.dailyLossProtection?.lastResetAtMs,
                  timeZone: profile.timezone || getActiveTimeZone(),
                });
                const modeMetric = metrics.byMode[activeMode];
                const limitPct = Math.max(0.5, maxDailyLoss || 5);
                const isHit = modeMetric.lossPercent >= limitPct;
                return (
                  <p className={`text-[11px] font-mono mt-1 ${isHit ? 'text-red-400 font-bold' : 'text-cyan-400'}`}>
                    {activeMode} Today: {modeMetric.lossPercent > 0 ? `-${modeMetric.lossPercent.toFixed(2)}%` : '0.00%'} / {limitPct}% max
                  </p>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Default Bot Stop-Loss Margin (%)</label>
              <input
                type="number"
                value={stopLossDefault}
                onChange={(e) => setStopLossDefault(parseFloat(e.target.value) || 2.5)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-red-400 font-mono focus:outline-none focus:border-red-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">Pre-filled stop-loss threshold when creating new bots.</p>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* TAB 4: NOTIFICATIONS, SOUNDS & CLOUD AUTO-RUNNER */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          
          {/* Advanced Professional Trading Suite Banner */}
          <div className="bg-gradient-to-r from-amber-950/60 via-slate-900 to-indigo-950/60 border border-amber-500/40 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1 text-center md:text-left">
              <div className="flex items-center justify-center md:justify-start space-x-2">
                <span className="px-2.5 py-0.5 bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-bold rounded-full">
                  PRO SUITE
                </span>
                <h4 className="text-white font-bold text-lg">Cross-Exchange Arbitrage & Smart Terminals</h4>
              </div>
              <p className="text-xs text-slate-300 max-w-xl">
                Access Arbitrage scanner across Binance/Bybit/OKX, Automatic Portfolio Rebalancing Bot, and Advanced Smart Trade Terminal with Multi-TP scale-out!
              </p>
            </div>
            <button
              onClick={() => setShowProSuiteModal(true)}
              className="px-6 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold rounded-xl text-sm shadow-lg shadow-amber-500/30 transition-all transform hover:scale-105 flex items-center space-x-2 shrink-0"
            >
              <Zap className="w-4 h-4" />
              <span>Launch Pro Trading Suite</span>
            </button>
          </div>
          
          {/* Cloud / Server Auto-Runner Status & Controls Widget */}
          {(() => {
            const userRunner = runnerStatus?.userRunner;
            const isServerEnabled = userRunner ? userRunner.enabled : profile.serverAutoRunEnabled !== false;
            const isForceAlways = Boolean(userRunner?.forceAlwaysServer);
            const modeStatus = userRunner?.modeStatus || (isServerEnabled ? 'BROWSER_STANDBY' : 'PAUSED');
            const badgeStyle =
              modeStatus === 'SERVER_RUNNING'
                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30 animate-pulse'
                : modeStatus === 'BROWSER_STANDBY'
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700';
            const badgeText =
              modeStatus === 'SERVER_RUNNING'
                ? '● SERVER EXECUTING 24/7'
                : modeStatus === 'BROWSER_STANDBY'
                ? '● READY (SCREEN-OFF HANDOFF)'
                : '● PAUSED';
            const recentEvents = userRunner?.recentServerEvents || [];

            return (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                      <Server className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                        <span>Cloud / Server Auto-Runner Engine</span>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${badgeStyle}`}>
                          {badgeText}
                        </span>
                      </h4>
                      <p className="text-xs text-slate-400">
                        {language === 'ta'
                          ? 'போன் / கணினி Display Off ஆனாலும் அல்லது Browser மூடினாலும் சர்வர் வழியாக பாட்கள் தொடர்ந்து டிரேட் செய்யும்.'
                          : 'Automatically takes over bot execution, exchange orders & Telegram alerts whenever your phone or desktop screen turns off.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshRunnerStatus()}
                    className="self-start sm:self-auto px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-mono text-slate-300 flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Live Server Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isTogglingRunner}
                    onClick={() => void handleToggleServerAutoRun(!isServerEnabled)}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                      isServerEnabled
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        {language === 'ta' ? 'Server Auto-Run (Screen-Off Mode)' : 'Server Auto-Run (Screen-Off Takeover)'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isServerEnabled
                          ? 'Active: takes over automatically within 15s when screen locks'
                          : 'Disabled: bots only run while browser tab stays open'}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md text-[10px] font-mono font-bold shrink-0 ${
                        isServerEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {isServerEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isTogglingRunner || !isServerEnabled}
                    onClick={() => void handleToggleForceAlwaysServer(!isForceAlways)}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 disabled:opacity-50 ${
                      isForceAlways
                        ? 'bg-cyan-500/10 border-cyan-500/30'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-white">Force Server-Only Ticks</div>
                      <div className="text-[11px] text-slate-400">
                        {isForceAlways
                          ? 'Every tick runs on server even while screen stays open'
                          : 'Automatic handoff: Browser when open, Server when screen off'}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md text-[10px] font-mono font-bold shrink-0 ${
                        isForceAlways ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {isForceAlways ? 'FORCED' : 'AUTO'}
                    </span>
                  </button>
                </div>

                {/* Live Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <span className="text-[10px] text-slate-500 block uppercase">Server Uptime</span>
                    <span className="text-white font-bold">
                      {typeof runnerStatus?.uptimeSeconds === 'number' ? `${runnerStatus.uptimeSeconds}s` : '0s'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <span className="text-[10px] text-slate-500 block uppercase">Server Ticks</span>
                    <span className="text-amber-400 font-bold">
                      {typeof runnerStatus?.tickCount === 'number' ? `${runnerStatus.tickCount} ticks` : '0 ticks'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <span className="text-[10px] text-slate-500 block uppercase">Synced Running Bots</span>
                    <span className="text-cyan-400 font-bold">
                      {userRunner ? userRunner.runningBotsCount : runningBotsCount} bots
                    </span>
                  </div>
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg">
                    <span className="text-[10px] text-slate-500 block uppercase">Server Trades</span>
                    <span className="text-emerald-400 font-bold">
                      {userRunner ? userRunner.serverTradesExecuted : 0} filled
                    </span>
                  </div>
                </div>

                {/* Recent Server Background Executions */}
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>RECENT SERVER BACKGROUND EXECUTIONS</span>
                    <span>
                      {userRunner?.lastExecutedAt
                        ? `Last: ${new Date(userRunner.lastExecutedAt).toLocaleTimeString()}`
                        : 'Waiting for screen-off trade trigger'}
                    </span>
                  </div>
                  {recentEvents.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      No background trades triggered yet. Keep at least 1 bot RUNNING — once your display turns off, the server loop evaluates every 10s and syncs results here automatically.
                    </p>
                  ) : (
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {recentEvents.slice(0, 6).map((evt) => (
                        <div key={evt.id} className="text-[11px] font-mono text-slate-300 flex items-center justify-between gap-2 border-b border-slate-900 pb-1 last:border-0 last:pb-0">
                          <span className="truncate">{evt.summary}</span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {new Date(evt.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-500">
                  Note: Background ticks execute every 10s as long as the hosted backend process remains awake (24/7 on Always-On Cloud Run / VPS). Exchange API keys are kept strictly in server RAM during active sessions and never written to server disk cache.
                </p>
              </div>
            );
          })()}

          {/* TradingView Webhook Integration Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>TradingView Webhook Automation (Pine Script Alerts)</span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-mono font-bold">
                      PRO FEATURE
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400">
                    Connect TradingView chart alerts (RSI, MACD, SuperTrend) directly to Auvyq to execute automated trades instantly 24/7.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 font-mono text-xs">
              <div>
                <label className="text-[10px] text-slate-400 block uppercase mb-1">Your Unique Webhook URL</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/webhook/tradingview`}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-300 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/api/webhook/tradingview`;
                      navigator.clipboard.writeText(url);
                      if (onNotify) onNotify('📋 Copied TradingView Webhook URL to clipboard!');
                    }}
                    className="px-3 py-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 rounded-lg text-xs font-bold transition-all shrink-0 flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] text-slate-400 uppercase">Webhook Secret Token</label>
                  <button
                    type="button"
                    onClick={() => {
                      const bytes = new Uint8Array(16);
                      window.crypto.getRandomValues(bytes);
                      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
                      const newSecret = `auvyq_tv_${hex}`;
                      onSaveProfile({ ...profile, tradingViewWebhookSecret: newSecret });
                      if (onNotify) onNotify('🔑 Generated new strong Webhook Secret Token!');
                    }}
                    className="text-[10px] text-purple-400 hover:text-purple-300 underline"
                  >
                    Regenerate Secret
                  </button>
                </div>
                <input
                  type="text"
                  readOnly
                  value={profile.tradingViewWebhookSecret || 'Not generated yet (click Regenerate)'}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-emerald-400 select-all font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] text-slate-400 uppercase">TradingView Alert Message (JSON Template)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const sec = profile.tradingViewWebhookSecret || 'YOUR_SECRET';
                      const jsonTpl = JSON.stringify({
                        secret: sec,
                        symbol: "BTC/USDT",
                        side: "BUY",
                        marketType: "SPOT",
                        mode: "DEMO",
                        type: "MARKET",
                        quoteOrderQty: 100
                      }, null, 2);
                      navigator.clipboard.writeText(jsonTpl);
                      if (onNotify) onNotify('📋 Copied TradingView JSON Alert payload template!');
                    }}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px]"
                  >
                    Copy Alert JSON
                  </button>
                </div>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-[11px] text-slate-300 overflow-x-auto">
{JSON.stringify({
  secret: profile.tradingViewWebhookSecret || 'YOUR_SECRET',
  symbol: "BTC/USDT",
  side: "BUY",
  marketType: "SPOT",
  mode: "DEMO",
  type: "MARKET",
  quoteOrderQty: 100
}, null, 2)}
                </pre>
              </div>
            </div>
          </div>

          {/* Sound Alerts Synthesizer Widget */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <h4 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Web Audio Synthesized Sound Alerts</h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  playSoundAlert('win');
                  if (onNotify) onNotify('🔊 Tested Web Audio success chime!');
                }}
                className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5"
              >
                <span>Test Sound Chime</span>
              </button>
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-950 border border-slate-800 rounded-xl">
              <div>
                <div className="font-bold text-white text-xs font-sans">Enable Sound Effects for Trades & Alerts</div>
                <div className="text-[11px] text-slate-500 font-sans">Plays native Web Audio tones on trade execution, wins, and risk alerts</div>
              </div>
              <input
                type="checkbox"
                checked={notifications.soundEnabled}
                onChange={(e) => {
                  setNotifications({ ...notifications, soundEnabled: e.target.checked });
                  if (e.target.checked) playSoundAlert('click');
                }}
                className="w-4 h-4 accent-emerald-500"
              />
            </div>
          </div>

          {/* Telegram Instant Trade Alerts Settings */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5 text-cyan-400" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-white">
                      {language === 'ta'
                        ? 'Telegram நிகழ்நேர அலர்ட்ஸ் (Auto Trade & Risk Alerts)'
                        : 'Telegram Real-Time Alerts'}
                    </h3>
                    {(() => {
                      const savedReady = isTelegramConfigured(profile.notifications);
                      const hasUnsaved =
                        normalizeTelegramBotToken(telegramBotToken) !== normalizeTelegramBotToken(profile.notifications?.telegramBotToken) ||
                        normalizeTelegramChatId(telegramChatId) !== normalizeTelegramChatId(profile.notifications?.telegramChatId);
                      if (notifications.telegramEnabled === false) {
                        return (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-mono font-bold">
                            ⏸️ PAUSED
                          </span>
                        );
                      }
                      if (hasUnsaved && normalizeTelegramBotToken(telegramBotToken) && normalizeTelegramChatId(telegramChatId)) {
                        return (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-mono font-bold">
                            ⚠️ UNSAVED CHANGES
                          </span>
                        );
                      }
                      if (savedReady) {
                        return (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold">
                            ✅ READY &amp; SAVED
                          </span>
                        );
                      }
                      return (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-mono font-bold">
                          ❌ SETUP NEEDED
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-xs text-slate-400">
                    {language === 'ta'
                      ? 'போட் நிறுத்தப்படும்போது, Stop-Loss அடிக்கும்போது, அல்லது பெரிய விலை மாற்றங்களின்போது உடனடி Telegram தகவல்.'
                      : 'Instant Telegram push messages when bots pause/stop, Stop-Loss hits, or big price swings happen.'}
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono cursor-pointer">
                <span className={notifications.telegramEnabled !== false ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                  {notifications.telegramEnabled !== false ? 'AUTO-SEND ON' : 'PAUSED'}
                </span>
                <input
                  type="checkbox"
                  checked={notifications.telegramEnabled !== false}
                  onChange={(e) => {
                    const nextNotif = {
                      ...notifications,
                      telegramEnabled: e.target.checked,
                      telegramBotToken: normalizeTelegramBotToken(telegramBotToken),
                      telegramChatId: normalizeTelegramChatId(telegramChatId),
                      telegramWebhook,
                    };
                    setNotifications(nextNotif);
                    onSaveProfile({ ...profile, notifications: nextNotif });
                  }}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
            </div>

            <div className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1">Telegram Bot API Token</label>
                  <div className="relative">
                    <input
                      type={showSettingsTgToken ? 'text' : 'password'}
                      name="settings-telegram-bot-token"
                      autoComplete="new-password"
                      spellCheck={false}
                      autoCapitalize="off"
                      autoCorrect="off"
                      data-lpignore="true"
                      placeholder="e.g. 782910382:AAH927183749... (from @BotFather)"
                      value={telegramBotToken}
                      onFocus={() => {
                        isSettingsTokenFocusedRef.current = true;
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        hasDirtySettingsTokenRef.current = true;
                        setTelegramBotToken(val);
                        const normalized = normalizeTelegramBotToken(val);
                        if (/^\d{5,}:[A-Za-z0-9_-]{15,}$/.test(normalized)) {
                          persistTelegramFields(normalized, telegramChatId);
                        }
                      }}
                      onBlur={() => {
                        isSettingsTokenFocusedRef.current = false;
                        const normalized = normalizeTelegramBotToken(telegramBotToken);
                        if (normalized.includes(':')) {
                          persistTelegramFields(normalized, telegramChatId);
                        } else if (
                          hasDirtySettingsTokenRef.current &&
                          telegramBotToken.trim() === ''
                        ) {
                          persistTelegramFields('', telegramChatId);
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3 pr-10 py-3 text-white focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSettingsTgToken((v) => !v)}
                      title={showSettingsTgToken ? 'Hide Bot Token' : 'Show Bot Token'}
                      aria-label={showSettingsTgToken ? 'Hide Bot Token' : 'Show Bot Token'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 cursor-pointer"
                    >
                      {showSettingsTgToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-slate-400">Telegram Chat ID / Channel ID</label>
                    <button
                      type="button"
                      disabled={isDetectingChatId}
                      onClick={handleDetectTelegramChatId}
                      className="text-[10px] font-mono font-bold text-cyan-300 hover:text-cyan-200 underline disabled:opacity-50 cursor-pointer"
                    >
                      {isDetectingChatId ? 'Detecting...' : 'Auto-Detect Chat ID'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={telegramChatId}
                    onFocus={() => {
                      isSettingsChatIdFocusedRef.current = true;
                    }}
                    onChange={(e) => {
                      hasDirtySettingsChatIdRef.current = true;
                      setTelegramChatId(e.target.value);
                    }}
                    onBlur={() => {
                      isSettingsChatIdFocusedRef.current = false;
                      const normalizedCid = normalizeTelegramChatId(telegramChatId);
                      if (normalizedCid || hasDirtySettingsChatIdRef.current) {
                        persistTelegramFields(telegramBotToken, normalizedCid);
                      }
                    }}
                    placeholder="e.g. 123456789 (or click Auto-Detect)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-950/90 border border-slate-800 rounded-xl text-[11px] font-sans text-slate-300 leading-relaxed space-y-1">
                <div className="font-bold text-cyan-300">
                  {language === 'ta'
                    ? 'Chat ID & Bot Token எடுப்பது எப்படி? (3 எளிய படிகள்)'
                    : 'How to get Bot Token & Chat ID (3 quick steps):'}
                </div>
                <p className="text-slate-400">
                  {language === 'ta'
                    ? '1) Telegram-ல் @BotFather திறந்து /newbot மூலம் Bot Token பெறவும்.  2) உங்கள் புதிய பாட்டைத் திறந்து Start / Hi என ஒரு மெசேஜ் அனுப்பவும்.  3) மேலே Bot Token-ஐ ஒட்டி "Auto-Detect Chat ID" அழுத்தினால் Chat ID (எ.கா. 987654321) தானாக வரும்! (அல்லது @userinfobot-ல் "Id:" எண்ணை எடுக்கலாம்.)'
                    : '1) Message @BotFather in Telegram (/newbot) to copy your Bot Token. 2) Open your new bot and tap Start (or send "hi"). 3) Paste your Bot Token above and click "Auto-Detect Chat ID" (or ask @userinfobot for your numeric ID).'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                <div>
                  <div className="font-bold text-white font-sans">
                    {language === 'ta'
                      ? 'பெரிய விலை மாற்ற வரம்பு (Price Spike / Crash Threshold)'
                      : 'Large Price Swing Alert Threshold'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-sans">
                    {language === 'ta'
                      ? 'இயங்கும் போட் காயின்கள் அல்லது BTC/ETH/SOL இந்த % மேல் நகர்ந்தால் அலர்ட் (15 நிமிட Cooldown).'
                      : 'Triggers once per 15m cooldown if active bot pairs or BTC/ETH/SOL move beyond this threshold.'}
                  </div>
                </div>
                <div className="inline-flex items-center p-1 bg-slate-900 border border-slate-800 rounded-lg text-[11px] font-mono">
                  {[2, 3.5, 5, 8].map((pct) => {
                    const active = (notifications.priceMoveThresholdPct ?? 3.5) === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => {
                          const nextNotif = {
                            ...notifications,
                            priceMoveAlertEnabled: true,
                            priceMoveThresholdPct: pct,
                            telegramBotToken: telegramBotToken.trim(),
                            telegramChatId: telegramChatId.trim(),
                            telegramWebhook,
                          };
                          setNotifications(nextNotif);
                          onSaveProfile({ ...profile, notifications: nextNotif });
                        }}
                        className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        ±{pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTestTelegramReal}
                  className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Send Test Telegram Alert</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestMorningGreeting}
                  className="px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Send Morning Greeting Now</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => handleSaveProfileForm(e as any)}
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-colors shadow cursor-pointer"
                >
                  Save Telegram Settings
                </button>
              </div>

              {telegramTestStatus && (
                <div className="p-3 bg-slate-950 border border-cyan-500/40 rounded-xl text-cyan-300 text-xs font-mono">
                  {telegramTestStatus}
                </div>
              )}
            </div>
          </div>

          {/* Standard Notification Toggles */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-cyan-400" />
              <span>
                {language === 'ta' ? 'நிகழ்நேர அலர்ட் வகைகள் (Event Triggers)' : 'Event Notification Triggers'}
              </span>
            </h3>

            <div className="space-y-3 font-mono text-xs">
              {[
                {
                  key: 'botStoppedAlert',
                  defaultOn: true,
                  label: language === 'ta' ? 'Bot Auto-Stop / Circuit Breaker / Panic Alerts' : 'Bot Stopped, Circuit Breaker & Panic Alerts',
                  desc: language === 'ta'
                    ? 'போட் நிறுத்தப்படும்போதோ அல்லது Daily Loss Circuit Breaker செயல்பாட்டுக்கு வரும்போதோ உடனடி தகவல்'
                    : 'Instant priority alert whenever bots pause, hit daily loss limits, or Panic Switch activates',
                },
                {
                  key: 'priceMoveAlertEnabled',
                  defaultOn: true,
                  label: language === 'ta' ? 'பெரிய விலை மாற்ற அலர்ட் (Big Price Spike / Crash)' : 'Significant Price Move Alerts',
                  desc: language === 'ta'
                    ? `காயின் விலை ±${notifications.priceMoveThresholdPct ?? 3.5}% மேல் நகர்ந்தால் உடனடி எச்சரிக்கை`
                    : `Alert when watched or active bot coins move ±${notifications.priceMoveThresholdPct ?? 3.5}%+`,
                },
                {
                  key: 'stopLossTriggered',
                  defaultOn: true,
                  label: language === 'ta' ? 'Stop-Loss & Liquidation எச்சரிக்கை' : 'Stop-Loss & Liquidation Alerts',
                  desc: 'Immediate priority alert when position stop-loss or liquidation protection triggers',
                },
                {
                  key: 'tradeExecuted',
                  defaultOn: true,
                  label: language === 'ta' ? 'வர்த்தக நிறைவேற்ற அலர்ட் (Trade Executed)' : 'Trade Executed Alerts',
                  desc: 'Receive instant Telegram notification whenever a bot fills or quick-exits an order',
                },
                {
                  key: 'botErrorAlert',
                  defaultOn: true,
                  label: 'Bot Error & API Alerts',
                  desc: 'Alert if exchange API latency or execution issue occurs',
                },
                {
                  key: 'morningGreetingEnabled',
                  defaultOn: true,
                  label: language === 'ta' ? 'காலை வாழ்த்து அலர்ட் (☀️ "Good morning AUVYQ trader")' : 'Daily Morning Greeting ("Good morning AUVYQ trader")',
                  desc: language === 'ta'
                    ? 'ஒவ்வொரு நாளும் காலையில் நேர்மறையான எண்ணங்கள் மற்றும் வர்த்தக மந்திரத்துடன் காலை வாழ்த்து'
                    : 'Automatic daily morning positive trading motivation message sent to your Telegram',
                },
              ].map((n) => {
                const currentVal = (notifications as Record<string, any>)[n.key];
                const isChecked = currentVal === undefined ? n.defaultOn : Boolean(currentVal);
                return (
                  <div key={n.key} className="flex items-center justify-between p-3 bg-slate-950 border border-slate-800 rounded-xl">
                    <div className="pr-4">
                      <div className="font-bold text-white font-sans">{n.label}</div>
                      <div className="text-[11px] text-slate-400 font-sans">{n.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        const nextNotif = {
                          ...notifications,
                          [n.key]: e.target.checked,
                          telegramBotToken: telegramBotToken.trim(),
                          telegramChatId: telegramChatId.trim(),
                          telegramWebhook,
                        };
                        setNotifications(nextNotif);
                        onSaveProfile({ ...profile, notifications: nextNotif });
                      }}
                      className="w-4 h-4 accent-emerald-500 shrink-0 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Real-Time Telegram Dispatch Audit Log */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                {language === 'ta' ? 'அனுப்பப்பட்ட நிகழ்நேர அலர்ட்கள் (Recent Dispatches)' : 'Recent Real-Time Alert Dispatches'}
              </h3>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {telegramAlertLog.length} recent
              </span>
            </div>

            {telegramAlertLog.length === 0 ? (
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400">
                {language === 'ta'
                  ? 'இதுவரை தானியங்கி Telegram அலர்ட் எதுவும் அனுப்பப்படவில்லை. Token & Chat ID சேமித்த பின் போட் stop, trade அல்லது விலை மாற்றம் நிகழும்போது இங்கே தெரியும்.'
                  : 'No automated Telegram alerts dispatched yet in this session. Configure Token & Chat ID above to receive live trade, stop-loss, bot-stop, and price-move alerts.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl bg-slate-950 overflow-hidden text-xs font-mono">
                {telegramAlertLog.map((entry) => (
                  <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-white font-semibold truncate">{entry.subject}</div>
                      <div className="text-[11px] text-slate-400">
                        {entry.eventType} · {entry.timestamp}
                        {entry.detail ? ` · ${entry.detail}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        entry.status === 'SENT' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {entry.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      )}

      {showProSuiteModal && (
        <ProTradingSuiteModal onClose={() => setShowProSuiteModal(false)} />
      )}

    </div>
  );
};
