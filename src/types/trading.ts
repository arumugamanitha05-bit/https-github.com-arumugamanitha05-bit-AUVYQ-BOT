export type Mode = 'PAPER' | 'DEMO' | 'LIVE';

export type StrategyType =
  | 'REAL_SMART_CONFLUENCE'
  | 'GRID'
  | 'DCA'
  | 'RSI_MOMENTUM'
  | 'MACD_CROSS'
  | 'AI_ADAPTIVE'
  | 'FUTURES_GRID'
  | 'SCALP';

export type BotStatus = 'RUNNING' | 'PAUSED' | 'STOPPED';

export type OrderSide = 'BUY' | 'SELL';

export type OrderType = 'MARKET' | 'LIMIT' | 'STOP_LOSS' | 'TAKE_PROFIT';

export type TimeframeOption = '1m' | '2m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '1w' | '1M' | '1y';

export type OrderStatus = 'OPEN' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELED' | 'EXPIRED';

export type TradeOutcome = 'WIN' | 'LOSS' | 'ENTRY' | 'OPEN' | 'CANCELED';

export interface CryptoTicker {
  symbol: string;        // e.g. "BTC/USDT"
  name: string;          // e.g. "Bitcoin"
  price: number;
  change24h: number;     // percentage change
  high24h: number;
  low24h: number;
  volume24h: number;     // in USD
  sparkline: number[];
  baseAsset: string;     // e.g. "BTC"
  quoteAsset: string;    // e.g. "USDT"
  timestamp?: number;    // Epoch ms when quote was observed
  updatedAt?: string;    // ISO timestamp fallback
  source?: 'BINANCE_LIVE' | 'SYNTHETIC' | 'FALLBACK' | 'LOCAL_MOCK';
  isSynthetic?: boolean;
}

export interface Candle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OrderBookFillLevel {
  price: number;
  quantity: number;
  notional: number;
}

export interface Order {
  id: string;
  botId?: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  amount: number;
  total: number;
  fee: number;
  status: OrderStatus;
  timestamp: string;
  entryTimestamp?: string;
  exitTimestamp?: string;
  isDemo: boolean;
  mode?: Mode;
  reason?: string;
  outcome?: TradeOutcome;
  pnl?: number;
  exchangeOrderId?: string;
  executionVenue?: string;
  analysisSummary?: string;
  // Step 3 Realistic Market Execution fields
  requestedQuantity?: number;
  filledQuantity?: number;
  remainingQuantity?: number;
  requestedPrice?: number;
  averageFillPrice?: number;
  slippage?: number;
  slippagePercent?: number;
  slippageCostUsdt?: number;
  spreadAtExecution?: number;
  spreadPercentAtExecution?: number;
  expiresAt?: string;
  fillLevels?: OrderBookFillLevel[];
  executionSequence?: number;
}

export interface BotConfig {
  lowerPrice?: number;
  upperPrice?: number;
  gridCount?: number;
  investmentAmount: number;
  spacing?: 'ARITHMETIC' | 'GEOMETRIC';
  
  // DCA specific
  baseOrderSize?: number;
  safetyOrderSize?: number;
  maxSafetyOrders?: number;
  priceDeviation?: number;

  // RSI specific
  rsiPeriod?: number;
  rsiBuyThreshold?: number;
  rsiSellThreshold?: number;

  // Global Risk controls
  takeProfitPercent?: number;
  stopLossPercent?: number;
  maxLossesPerDay?: number;
  leverage?: number;
  futuresSide?: 'LONG' | 'SHORT';
  marginType?: 'CROSS' | 'ISOLATED';

  // Futures Multi-Level Take-Profit (TP1, TP2, TP3) & Auto Breakeven SL
  multiTpEnabled?: boolean;
  tp1Percent?: number;
  tp2Percent?: number;
  tp3Percent?: number;
  tp1ClosePercent?: number;
  tp2ClosePercent?: number;
  moveSlOnTp1?: boolean;

  // Trailing Profit Protection & Grid Shifting
  trailingStopEnabled?: boolean;
  trailingStopPercent?: number;
  trailingProfitBufferPercent?: number;
  estimatedSlippagePercent?: number;
  trailingUpGridEnabled?: boolean;

  // Signal Confirmation, Overtrading & Drawdown Controls
  signalCooldownMs?: number;
  maxPriceAgeMs?: number;
  bearishConfirmationTicks?: number;
  bearishExitMinScore?: number;
  maxDrawdownPercent?: number;

  // Auto-Pause After Trade Close (Profit or Loss)
  autoPauseOnTradeClose?: boolean;
}

export interface BotLog {
  id: string;
  timestamp: string;
  level: 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';
  message: string;
}

export interface BotGridOrder {
  id: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  amount: number;
  total: number;
  status: OrderStatus; // OPEN | PARTIALLY_FILLED | FILLED | CANCELED | EXPIRED
  createdAt: string;
  reason?: string;
  outcome?: TradeOutcome;
  pnl?: number;
  requestedQuantity?: number;
  filledQuantity?: number;
  remainingQuantity?: number;
  requestedPrice?: number;
  averageFillPrice?: number;
  slippage?: number;
  slippagePercent?: number;
  slippageCostUsdt?: number;
  spreadAtExecution?: number;
  spreadPercentAtExecution?: number;
  fillLevels?: OrderBookFillLevel[];
  expiresAt?: string;
  fillCount?: number;
}

export interface SpotAssetBalance {
  asset?: string;
  freeQuantity?: number;
  lockedQuantity?: number;
  totalQuantity?: number;
  averageCostBasis?: number;
  remainingEntryFee?: number;
  updatedAt?: string;
  // Backward-compatible aliases kept synchronized with freeQuantity / lockedQuantity / averageCostBasis
  available: number;
  reserved: number;
  averageCost?: number;
}

export type LedgerTransactionType =
  | 'INITIAL_DEPOSIT'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'BALANCE_ADJUSTMENT'
  | 'BUY_RESERVE'
  | 'BUY_FILL'
  | 'BUY_FEE'
  | 'SELL_RESERVE'
  | 'SELL_PROCEEDS'
  | 'SELL_FEE'
  | 'REALIZED_PNL'
  | 'ORDER_CANCEL_RELEASE';

export interface WalletLedgerEntry {
  txId: string;
  idempotencyKey: string;
  timestamp: string;
  mode: Mode;
  type: LedgerTransactionType;
  asset: string;
  symbol?: string;
  orderId?: string;
  botId?: string;
  cashDelta: number;
  availableCashDelta: number;
  reservedCashDelta: number;
  assetDelta: number;
  freeAssetDelta: number;
  lockedAssetDelta: number;
  price?: number;
  quantity?: number;
  principal?: number;
  fee?: number;
  grossPnl?: number;
  allocatedEntryFee?: number;
  realizedPnl?: number;
  balanceAfter: number;
  availableAfter: number;
  reservedAfter: number;
  note: string;
}

export interface CashReservation {
  orderId: string;
  botId?: string;
  symbol: string;
  mode: Mode;
  amount: number;
  principal: number;
  estimatedFee: number;
  createdAt: string;
  requestedPrice?: number;
  remainingQuantity?: number;
}

export interface WalletAccount {
  mode: Mode;
  initialDeposit: number;
  preLedgerBaselineCash: number;
  availableUsdt: number;
  reservedUsdt: number;
  totalCash: number;
  realizedPnl: number;
  totalFeesPaid: number;
  holdings: Record<string, SpotAssetBalance>;
  cashReservations: Record<string, CashReservation>;
  ledger: WalletLedgerEntry[];
  appliedTransactionKeys: string[];
  appliedTransactionHashes?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SpotPosition {
  id: string;
  botId: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  quantity: number;
  entryPrice: number;
  entryTotal: number;
  entryFee: number;
  openedAt: string;
  entryOrderId: string;
  mode: Mode;
}

export interface FuturesPosition {
  id: string;
  botId: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  leverage: number;
  marginType: 'ISOLATED' | 'CROSS';
  marginUsed: number;
  quantity: number;
  entryPrice: number;
  entryTotal: number;
  entryFee: number;
  entryFeeDeductedUpfront?: boolean;
  liquidationPrice: number;
  takeProfitPrice: number;
  stopLossPrice: number;
  bestPrice: number;
  openedAt: string;
  initialQuantity?: number;
  initialMarginUsed?: number;
  tp1Price?: number;
  tp2Price?: number;
  tp3Price?: number;
  tp1Hit?: boolean;
  tp2Hit?: boolean;
  accumulatedFundingPnl?: number;
  lastFundingSettledAt?: string;
}

export type BotPauseSource = 'USER' | 'CIRCUIT_BREAKER' | 'PANIC' | 'BOT_LOSS_LIMIT' | 'TRADE_COMPLETE';

export type SharedMarketType = 'SPOT' | 'FUTURES';

export interface CopiedBotMetadata {
  shareId: string;
  sourceBotId?: string;
  ownerUid?: string;
  ownerName: string;
  strategyTitle: string;
  copiedAt: string;
  sourceOrigin: 'COMMUNITY' | 'MY_BOT' | 'BACKTEST_TEMPLATE';
}

export interface SharedBotConfigSnapshot {
  investmentAmount: number;
  gridCount?: number;
  lowerPrice?: number;
  upperPrice?: number;
  spacing?: 'ARITHMETIC' | 'GEOMETRIC';
  baseOrderSize?: number;
  safetyOrderSize?: number;
  maxSafetyOrders?: number;
  priceDeviation?: number;
  rsiPeriod?: number;
  rsiBuyThreshold?: number;
  rsiSellThreshold?: number;
  takeProfitPercent?: number;
  stopLossPercent?: number;
  trailingStopEnabled?: boolean;
  trailingStopPercent?: number;
  trailingUpGridEnabled?: boolean;
  leverage?: number;
  futuresSide?: 'LONG' | 'SHORT';
  marginType?: 'CROSS' | 'ISOLATED';
  multiTpEnabled?: boolean;
  tp1Percent?: number;
  tp2Percent?: number;
  tp3Percent?: number;
  tp1ClosePercent?: number;
  tp2ClosePercent?: number;
  moveSlOnTp1?: boolean;
  autoPauseOnTradeClose?: boolean;
}

export interface SharedBotStrategy {
  shareId: string;
  ownerUid: string;
  ownerDisplayName: string;
  sourceBotId: string;
  title: string;
  description: string;
  pair: string;
  strategy: StrategyType;
  marketType: SharedMarketType;
  mode: 'PAPER';
  pnlPercent: number;
  totalPnL: number;
  winRate: number;
  tradesExecuted: number;
  config: SharedBotConfigSnapshot;
  copyCount: number;
  isPublic: boolean;
  sourceKind?: 'COMMUNITY' | 'MY_BOT' | 'BACKTEST_TEMPLATE';
  createdAtIso: string;
  updatedAtIso: string;
}

export interface BotModel {
  id: string;
  name: string;
  pair: string;
  strategy: StrategyType;
  mode: Mode;
  status: BotStatus;
  createdTime: string;
  startedAt?: string;
  lastActivityAt?: string;
  totalPnL: number;
  pnlPercent: number;
  winCount: number;
  lossCount: number;
  tradesExecuted: number;
  activeOrdersCount: number;
  maxOpenPositions?: number;
  openPosition?: SpotPosition | null;
  futuresPosition?: FuturesPosition | null;
  lastEntryPrice?: number;
  highWatermarkPrice?: number;
  activeTrailingStopPrice?: number;
  averageCostBasis?: number;
  lastExecutionTimestamp?: number;
  statsResetAtMs?: number;
  processedSignalKeys?: string[];
  lastProcessedTickSignature?: string;
  bearishConfirmationCount?: number;
  pausedBy?: BotPauseSource;
  pauseReason?: string;
  pausedMode?: Mode;
  dailyLosses?: number;
  lastLossDate?: string;
  copiedFrom?: CopiedBotMetadata;
  config: BotConfig;
  logs: BotLog[];
  activeGridOrders?: BotGridOrder[];
}

export type BacktestPeriod = '7D' | '30D' | '90D' | '180D';
export type BacktestInterval = '15m' | '1h' | '4h' | '1d';
export type BacktestDataSource = 'BINANCE_LIVE' | 'BINANCE_DIRECT' | 'FALLBACK';

export interface BacktestTradeRecord {
  id: string;
  barIndex: number;
  timestamp: number;
  time: string;
  side: 'BUY' | 'SELL' | 'LONG_ENTRY' | 'LONG_EXIT' | 'SHORT_ENTRY' | 'SHORT_EXIT';
  price: number;
  quantity: number;
  notional: number;
  fee: number;
  pnl: number | null;
  pnlPct: number | null;
  equityAfter: number;
  reason: string;
}

export interface BacktestEquityPoint {
  timestamp: number;
  time: string;
  price: number;
  equity: number;
  buyHoldEquity: number;
  drawdownPct: number;
}

export interface BacktestRunInput {
  pair: string;
  strategy: StrategyType;
  period: BacktestPeriod;
  interval: BacktestInterval;
  initialBalance: number;
  feeRatePct?: number;
  slippagePct?: number;
  config: BotConfig;
}

export interface BacktestResult {
  pair: string;
  strategy: StrategyType;
  timeframe: string;
  interval?: BacktestInterval;
  dataSource?: BacktestDataSource;
  candleCount?: number;
  startTime?: number;
  endTime?: number;
  initialBalance: number;
  finalBalance: number;
  netProfit: number;
  roiPercent: number;
  buyAndHoldRoiPercent?: number;
  alphaPercent?: number;
  winRate: number;
  winCount?: number;
  lossCount?: number;
  sharpeRatio: number;
  sortinoRatio?: number;
  profitFactor: number;
  maxDrawdown: number;
  maxDrawdownUsd?: number;
  totalTrades: number;
  totalFeesPaid?: number;
  avgTradePnl?: number;
  bestTradePnl?: number;
  worstTradePnl?: number;
  avgHoldBars?: number;
  equityCurve: {
    time: string;
    equity: number;
    timestamp?: number;
    price?: number;
    buyHoldEquity?: number;
    drawdownPct?: number;
  }[];
  trades?: BacktestTradeRecord[];
}

export interface DemoApiKey {
  id: string;
  name: string;
  apiKey: string;
  apiSecret: string;
  permissions: ('READ' | 'TRADE' | 'WITHDRAW_DEMO')[];
  createdAt: string;
  lastUsed: string;
}

export interface ExchangeKeyConfig {
  exchangeId: 'binance' | 'bybit' | 'coinbase' | 'kraken' | 'kucoin';
  name: string;
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
  isConnected: boolean;
  isTestnet: boolean;
  marketType?: 'SPOT' | 'FUTURES' | 'BOTH';
  canTradeSpot?: boolean;
  canTradeFutures?: boolean;
  spotBaseUrl?: string;
  futuresBaseUrl?: string;
  lastSyncedSpotUsdt?: number;
  lastSyncedFuturesUsdt?: number;
  ipWhitelist: string[];
  lastValidated?: string;
}

export interface DailyLossProtection {
  enabled: boolean;
  maxLossesPerDay: number;          // e.g. 2 or 3 losses
  currentDayLosses: number;         // count of losses today
  consecutiveLosses: number;        // consecutive losses count
  consecutiveLossLimit: number;     // e.g. 2 or 3
  autoPauseBots: boolean;           // auto-pause bots when limit hit
  lastLossDate: string;             // YYYY-MM-DD (UTC)
  isCircuitBreakerTripped: boolean;  // true when auto-paused
  trippedAt?: string;               // timestamp of trip
  trippedReason?: string;           // reason message
  trippedMode?: Mode;               // trading mode affected by circuit breaker
  lastResetAtMs?: number;           // epoch ms when user last manually reset/resumed counter
}

export interface ReferralRecord {
  id: string;
  friendName: string;
  friendEmail: string;
  status: 'REGISTERED' | 'ACTIVE_TRADER' | 'REWARD_CLAIMED';
  joinedDate: string;
  pointsEarned: number;
  bonusUsdtEarned: number;
}

export interface UserProfile {
  name: string;
  email: string;
  paperBalance: number;
  futuresPaperBalance?: number;
  futuresPaperInitialBalance?: number;
  demoBalance?: number;
  liveBalance?: number;
  initialPaperBalance: number;
  spotHoldings?: Partial<Record<Mode, Record<string, SpotAssetBalance>>>;
  wallets?: Partial<Record<Mode, WalletAccount>>;
  panicKillSwitchActive: boolean;
  maxDailyLossLimit: number;
  stopLossDefault: number;
  dailyLossProtection: DailyLossProtection;
  notifications: {
    tradeExecuted: boolean;
    stopLossTriggered: boolean;
    botErrorAlert: boolean;
    botStoppedAlert?: boolean;
    dailyPnLSummary: boolean;
    soundEnabled: boolean;
    telegramEnabled?: boolean;
    telegramBotToken?: string;
    telegramChatId?: string;
    telegramWebhook?: string;
    priceMoveAlertEnabled?: boolean;
    priceMoveThresholdPct?: number;
    morningGreetingEnabled?: boolean;
    lastMorningGreetingDate?: string;
  };
  theme: 'dark' | 'light';
  language?: 'en' | 'ta' | 'si';
  timezone?: string;
  // Referral Program
  referralCode?: string;
  referralPoints?: number;
  totalReferredUsers?: number;
  referralEarningsUsdt?: number;
  referralsList?: ReferralRecord[];
  // Auto Spot Pair Scanner & Pilot Config
  autoSpotPilot?: AutoSpotPilotConfig;
  // Auto Futures Perpetual Scanner & Pilot Config
  autoFuturesPilot?: AutoFuturesPilotConfig;
  // AI Emotional Filter & Market Panic Auto-Guard Config
  emotionalFilter?: EmotionalFilterConfig;
  // Server Auto-Runner (continues execution when display is off / browser closed)
  serverAutoRunEnabled?: boolean;
  tradingViewWebhookSecret?: string;
}

export type EmotionalFilterSensitivity = 'CONSERVATIVE' | 'BALANCED' | 'STRICT';

export type MarketPanicLevel = 'CALM' | 'CAUTION' | 'PANIC' | 'EXTREME_PANIC';

export interface EmotionalFilterConfig {
  enabled: boolean;
  sensitivity: EmotionalFilterSensitivity;
  blockNewEntriesInPanic: boolean;
  autoTightenStopLossInPanic: boolean;
  pauseFuturesInExtremePanic: boolean;
  telegramPanicAlertEnabled: boolean;
  manualPanicOverrideUntil?: number;
}

export interface AutoSpotPilotConfig {
  enabled: boolean;
  maxConcurrentBots: number;
  capitalPerBot: number;
  strategyPreference: 'AUTO' | 'GRID' | 'REAL_SMART_CONFLUENCE' | 'MACD_CROSS' | 'DCA' | 'RSI_MOMENTUM';
  lastAutoLaunchAt?: number;
  updatedAt?: number;
}

export interface AutoFuturesPilotConfig {
  enabled: boolean;
  maxConcurrentBots: number;
  capitalPerBot: number;
  leverage: number;
  marginType: 'ISOLATED' | 'CROSS';
  sidePreference: 'AUTO' | 'LONG' | 'SHORT' | 'NEUTRAL';
  lastAutoLaunchAt?: number;
  userSetLeverage?: boolean;
  updatedAt?: number;
}

export interface AutoSpotCandidate {
  symbol: string;
  name: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  volatilityPct: number;
  rangePositionPct: number;
  score: number;
  isUptrend?: boolean;
  recommendedStrategy: 'GRID' | 'REAL_SMART_CONFLUENCE' | 'MACD_CROSS' | 'DCA' | 'RSI_MOMENTUM';
  lowerPrice: number;
  upperPrice: number;
  gridCount: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  reason: string;
  source: 'BINANCE_SPOT_SCANNER' | 'LOCAL_MARKET_SCANNER';
}

export interface AutoFuturesCandidate {
  symbol: string;
  contractSymbol: string;
  name: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  markPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  volatilityPct: number;
  rangePositionPct: number;
  fundingRatePct: number;
  score: number;
  isUptrend?: boolean;
  recommendedSide: 'LONG' | 'SHORT' | 'NEUTRAL';
  recommendedLeverage: number;
  lowerPrice: number;
  upperPrice: number;
  gridCount: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  tp1Percent?: number;
  tp2Percent?: number;
  tp3Percent?: number;
  reason: string;
  source: 'BINANCE_FUTURES_SCANNER' | 'LOCAL_FUTURES_FALLBACK';
}

export type NewsSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type NewsImpact = 'HIGH' | 'MEDIUM' | 'LOW';
export type NewsCategory =
  | 'ALL'
  | 'BREAKING'
  | 'BITCOIN'
  | 'ETHEREUM'
  | 'ALTCOINS'
  | 'REGULATION'
  | 'MACRO'
  | 'FOREX'
  | 'GOLD'
  | 'TECHNICAL';

export interface CryptoNewsItem {
  id: string;
  title: string;
  summary: string;
  fullContent?: string;
  titleTa?: string;
  summaryTa?: string;
  fullContentTa?: string;
  titleSi?: string;
  summarySi?: string;
  fullContentSi?: string;
  source: string;
  url?: string;
  timestamp: string;
  publishedAt: number;
  sentiment: NewsSentiment;
  impact: NewsImpact;
  category: NewsCategory;
  relatedSymbols: string[];
  suggestedStrategy?: StrategyType;
  readTime?: string;
  author?: string;
  isLive?: boolean;
  feedProvider?: string;
}

export type ForexCalendarImpact = 'HIGH' | 'MEDIUM' | 'LOW' | 'HOLIDAY';

export interface ForexCalendarEvent {
  id: string;
  title: string;
  titleTa?: string;
  titleSi?: string;
  country: string;
  dateIso: string;
  timestamp: number;
  impact: ForexCalendarImpact;
  isRedFolder: boolean;
  forecast: string;
  previous: string;
  actual?: string;
  minutesUntil: number;
}

export type AccountStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED';

export type UserRole = 'USER' | 'SUPER_ADMIN';

export interface FirebaseUserAccount {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  authProvider: 'password' | 'google';
  role: UserRole;
  accountStatus: AccountStatus;
  statusReason: string;
  referralCode: string;
  referredByCode: string;
  referralPoints: number;
  paperBalance: number;
  demoBalance: number;
  liveBalance: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface EmailRegistrationLockRecord {
  emailKey: string;
  normalizedEmail: string;
  ownerUid: string;
  approvedUid: string;
  accountStatus: AccountStatus | 'DELETED';
  createdAt?: any;
  updatedAt?: any;
}

export interface FirestoreReferralRecord {
  referralId: string;
  referrerCode: string;
  referrerUid: string;
  refereeUid: string;
  refereeName: string;
  refereeEmail: string;
  pointsAwarded: number;
  bonusUsdtAwarded: number;
  status: 'REGISTERED' | 'REWARD_CLAIMED';
  createdAt?: any;
}

export interface AdminAuditLogRecord {
  logId: string;
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetEmail: string;
  action: 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED' | 'PROMOTED_ADMIN' | 'DELETED';
  reason: string;
  createdAt?: any;
}

export type PaymentMethodType = 'CRYPTO_WALLET' | 'EXCHANGE_PAY' | 'BANK_ACCOUNT' | 'CARD';
export type WalletCurrency = 'USDT' | 'BTC' | 'ETH' | 'USDC' | 'USD' | 'LKR';

export interface PaymentWalletMethod {
  walletId: string;
  uid: string;
  label: string;
  methodType: PaymentMethodType;
  networkOrProvider: string;
  addressOrNumber: string;
  currency: WalletCurrency;
  isDefault: boolean;
  isVerified: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export type TransferDirection = 'DEPOSIT_TO_BOT' | 'WITHDRAW_TO_WALLET' | 'EXCHANGE_INTERNAL';

export interface ExchangeTransferRecord {
  transferId: string;
  uid: string;
  direction: TransferDirection;
  fromAccount: string;
  toAccount: string;
  walletId: string;
  asset: 'USDT' | 'BTC' | 'ETH' | 'USDC';
  network: string;
  amount: number;
  fee: number;
  txHash: string;
  status: 'COMPLETED' | 'PROCESSING' | 'FAILED';
  note: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface AiBotDraft {
  name?: string;
  symbol: string;
  strategy: StrategyType;
  targetMode?: Mode;
  lowerPrice?: number;
  upperPrice?: number;
  gridCount?: number;
  spacing?: 'ARITHMETIC' | 'GEOMETRIC';
  investmentAmount?: number;
  baseOrderSize?: number;
  safetyOrderSize?: number;
  maxSafetyOrders?: number;
  priceDeviation?: number;
  rsiPeriod?: number;
  rsiBuyThreshold?: number;
  rsiSellThreshold?: number;
  takeProfitPercent?: number;
  stopLossPercent?: number;
  trailingStopEnabled?: boolean;
  trailingStopPercent?: number;
  trailingUpGridEnabled?: boolean;
  leverage?: number;
  futuresSide?: 'LONG' | 'SHORT';
  marginType?: 'CROSS' | 'ISOLATED';
  multiTpEnabled?: boolean;
  tp1Percent?: number;
  tp2Percent?: number;
  tp3Percent?: number;
  tp1ClosePercent?: number;
  tp2ClosePercent?: number;
  moveSlOnTp1?: boolean;
  autoPauseOnTradeClose?: boolean;
  rationale?: string;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  totalUsdt: number;
}

export interface OrderBookSnapshot {
  symbol: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  bestBid: number;
  bestAsk: number;
  spread?: number;
  midPrice?: number;
  spreadPct: number;
  bidLiquidityUsdt: number;
  askLiquidityUsdt: number;
  imbalancePct: number;
  biggestBidWall?: OrderBookLevel | null;
  biggestAskWall?: OrderBookLevel | null;
  source: 'BINANCE_LIVE' | 'UNAVAILABLE';
  timestamp: number;
  lastUpdateId?: number;
}

export interface BookTickerQuote {
  symbol: string;
  bidPrice: number;
  bidQty: number;
  askPrice: number;
  askQty: number;
  spread: number;
  midPrice: number;
  spreadPct: number;
  timestamp: number;
  source: 'BINANCE_LIVE' | 'UNAVAILABLE';
}

export interface TechnicalIndicatorsSnapshot {
  rsi14: number;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  macdCrossover: 'BULLISH_CROSS' | 'BEARISH_CROSS' | 'NONE';
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  bollingerUpper: number;
  bollingerMiddle: number;
  bollingerLower: number;
  bollingerBandwidthPct: number;
  bollingerPercentB: number;
  vwap: number;
  atr14: number;
  atrPct: number;
  stochK: number;
  stochD: number;
  adx14: number;
  volumeRatio: number;
  score: number; // -100 to +100
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  signals: string[];
}

export interface CandlestickPatternSignal {
  name: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  strength: number; // 1 to 3
  candleIndex: number;
  price: number;
  description: string;
}

export interface MarketStructureSnapshot {
  trend: 'UPTREND' | 'DOWNTREND' | 'CONSOLIDATION';
  nearestSupport: number;
  nearestResistance: number;
  fib382: number;
  fib500: number;
  fib618: number;
  distanceToSupportPct: number;
  distanceToResistancePct: number;
  priceZone: 'NEAR_SUPPORT' | 'NEAR_RESISTANCE' | 'GOLDEN_POCKET_618' | 'MID_RANGE';
  orderbookImbalancePct: number;
  score: number; // -100 to +100
  signals: string[];
}

export interface FundamentalMetricsData {
  symbol: string;
  name?: string;
  marketCapUsd: number;
  fullyDilutedValuationUsd: number;
  circulatingSupply: number;
  maxSupply: number | null;
  volume24hUsd: number;
  volumeToMcapRatioPct: number;
  marketCapRank: number | null;
  athUsd: number;
  athChangePct: number;
  priceChange7dPct: number;
  priceChange30dPct: number;
  source: 'COINGECKO_LIVE' | 'UNAVAILABLE';
  updatedAt: number;
}

export interface InstitutionalSentimentData {
  symbol: string;
  macroReferenceSymbol?: string;
  topTraderPositionLongPct: number;
  topTraderPositionShortPct: number;
  topTraderPositionRatio: number;
  topTraderAccountRatio: number;
  globalRetailLongPct: number;
  globalRetailShortPct: number;
  globalRetailRatio: number;
  smartMoneyDivergence: number; // topTraderPositionRatio - globalRetailRatio
  takerBuySellRatio: number;
  fundingRatePct: number;
  openInterestContracts: number;
  fearGreedValue: number;
  fearGreedClassification: string;
  source: 'BINANCE_FUTURES_LIVE' | 'UNAVAILABLE';
  updatedAt: number;
}

export type MarketAnalysisVerdict = 'STRONG_BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG_SELL';

export interface RealMarketAnalysisResult {
  symbol: string;
  timeframe: TimeframeOption;
  currentPrice: number;
  analyzedAt: number;
  candleCount: number;
  indicators: TechnicalIndicatorsSnapshot;
  candlestickPatterns: CandlestickPatternSignal[];
  candlestickScore: number;
  technicalStructure: MarketStructureSnapshot;
  fundamentals?: FundamentalMetricsData | null;
  fundamentalScore: number;
  fundamentalSignals: string[];
  institutional?: InstitutionalSentimentData | null;
  institutionalScore: number;
  institutionalSignals: string[];
  overallScore: number; // -100 to +100
  confidence: number; // 0 to 100
  verdict: MarketAnalysisVerdict;
  reasons: string[];
}

export interface ExchangeBalanceEntry {
  asset: string;
  free: number;
  locked: number;
  total: number;
}

export interface ExchangeLiveAccountSummary {
  exchangeId: 'binance' | 'bybit';
  isTestnet: boolean;
  marketType?: 'SPOT' | 'FUTURES' | 'BOTH';
  canTrade: boolean;
  canTradeSpot?: boolean;
  canTradeFutures?: boolean;
  usdtFree: number;
  usdtLocked: number;
  usdtTotal: number;
  spotUsdtFree?: number;
  spotUsdtTotal?: number;
  futuresUsdtFree?: number;
  futuresUsdtTotal?: number;
  spotBaseUrl?: string;
  futuresBaseUrl?: string;
  futuresPositionsCount?: number;
  balances: ExchangeBalanceEntry[];
  syncedAt: number;
}

export type ValidationStatus =
  | 'INSUFFICIENT DATA'
  | 'UNDER OBSERVATION'
  | 'POSITIVE PERFORMANCE'
  | 'NEGATIVE PERFORMANCE'
  | 'HIGH RISK';

export type DataSourceCategory =
  | 'PAPER_TRADING'
  | 'BACKTEST'
  | 'HISTORICAL_IMPORTED';

export type PerformanceDateRange = '7D' | '30D' | '60D' | '90D';

export interface CompletedTradeRecord {
  id: string;
  botId: string;
  botName: string;
  strategy: StrategyType;
  symbol: string;
  mode: Mode;
  openedAt: string;
  closedAt: string;
  durationMs: number;
  entryPrice: number;
  exitPrice: number;
  requestedQuantity: number;
  filledQuantity: number;
  entryFee: number;
  exitFee: number;
  totalFees: number;
  slippageCostUsdt: number;
  grossPnlBeforeCosts: number;
  grossPnlFromFills: number;
  netRealizedPnl: number;
  outcome: 'WIN' | 'LOSS';
  entryOrderIds: string[];
  exitOrderIds: string[];
}

export interface PartialPositionReport {
  botId: string;
  symbol: string;
  entryPrice: number;
  entryQuantity: number;
  filledExitQuantity: number;
  remainingQuantity: number;
  realizedPartialPnl: number;
  feesPaid: number;
  slippageCostUsdt: number;
  unrealizedPnl: number;
}

export interface EquityPoint {
  timestamp: string;
  label: string;
  equity: number;
  drawdownPct: number;
  cumulativeNetPnl: number;
}

export interface BotPerformanceReport {
  botId: string;
  botName: string;
  pair: string;
  strategy: StrategyType;
  mode: Mode;
  status: BotStatus;
  dataCategory: DataSourceCategory;
  totalCompletedTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number | null;
  grossProfit: number;
  grossLoss: number;
  tradingFees: number;
  slippageCost: number;
  netRealizedPnl: number;
  unrealizedPnl: number;
  realizedPartialPnl: number;
  partialOpenPositions: PartialPositionReport[];
  totalAllocatedCapital: number;
  availableCapital: number;
  reservedCapital: number;
  maxDrawdownPct: number;
  maxDrawdownUsd: number;
  averageWinningTrade: number;
  averageLosingTrade: number;
  profitFactor: number | null;
  consecutiveWins: number;
  consecutiveLosses: number;
  currentConsecutiveWins: number;
  currentConsecutiveLosses: number;
  totalTradingDurationMs: number;
  excludedOpenOrdersCount: number;
  excludedCanceledExpiredCount: number;
  buyEntriesCount: number;
  completedTrades: CompletedTradeRecord[];
  equityCurve: EquityPoint[];
  validationStatus: ValidationStatus;
  validationReasons: string[];
  insufficientDataReasons: string[];
}

export interface StrategyValidationReport {
  strategy: StrategyType;
  label: string;
  isSpotSupported: boolean;
  botsCount: number;
  totalCompletedTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number | null;
  grossProfit: number;
  grossLoss: number;
  tradingFees: number;
  slippageCost: number;
  netRealizedPnl: number;
  unrealizedPnl: number;
  realizedPartialPnl: number;
  totalAllocatedCapital: number;
  maxDrawdownPct: number;
  maxDrawdownUsd: number;
  averageWinningTrade: number;
  averageLosingTrade: number;
  profitFactor: number | null;
  consecutiveWins: number;
  consecutiveLosses: number;
  totalTradingDurationMs: number;
  validationStatus: ValidationStatus;
  classification: 'POSITIVE_NET_PNL' | 'NEGATIVE_NET_PNL' | 'INSUFFICIENT_SAMPLE' | 'INCOMPLETE_DATA';
  reasons: string[];
  insufficientDataReasons: string[];
  periodConsistency: {
    netPnl7d: number | null;
    trades7d: number;
    netPnl30d: number | null;
    trades30d: number;
    netPnl60d: number | null;
    trades60d: number;
    netPnl90d: number | null;
    trades90d: number;
  };
}

export type IntegrityIssueCode =
  | 'MISSING_ENTRY_RECORD'
  | 'MISSING_EXIT_RECORD'
  | 'DUPLICATE_ORDER_ID'
  | 'DUPLICATE_FILL_KEY'
  | 'UNMATCHED_FEE'
  | 'LEDGER_BALANCE_MISMATCH'
  | 'ORDER_LEDGER_PNL_MISMATCH'
  | 'BOT_COUNTER_DIVERGENCE'
  | 'UNEXPLAINED_WALLET_DELTA'
  | 'INCOMPLETE_ORDER_DATA';

export interface IntegrityIssue {
  code: IntegrityIssueCode;
  severity: 'ERROR' | 'WARN' | 'INFO';
  message: string;
  botId?: string;
  orderId?: string;
  txId?: string;
  expected?: number;
  actual?: number;
}

export interface DataIntegrityReport {
  status: 'CLEAN' | 'ISSUES_DETECTED';
  checkedAt: string;
  issues: IntegrityIssue[];
  walletReconciliationStatus: 'RECONCILED' | 'DISCREPANCY_DETECTED' | 'NO_WALLET';
  summary: {
    totalOrdersInspected: number;
    duplicateOrdersCount: number;
    unmatchedExitOrdersCount: number;
    incompleteOrdersCount: number;
    ledgerEntriesCount: number;
    unresolvedDiscrepanciesCount: number;
  };
}

export interface IsolatedTestWalletState {
  walletId: 'TEST_WALLET_100';
  label: 'TEST WALLET';
  initialBalanceUsdt: number;
  unallocatedReserveFloorUsdt: number;
  wallet: WalletAccount;
  bots: BotModel[];
  orders: Order[];
  protection: DailyLossProtection;
  createdAt: string;
  updatedAt: string;
  lastResetAt?: string;
  lastBackupAt?: string;
}

export interface TestWalletHistoryBackup {
  version: string;
  backedUpAt: string;
  reason: string;
  state: IsolatedTestWalletState;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  createdAtIso?: string;
  sentiment?: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'CAUTION';
  followUpPrompts?: string[];
  suggestedBot?: AiBotDraft;
  source?: string;
  isError?: boolean;
}

export interface PlatformProgramConfig {
  configId: 'main';
  referralEnabled: boolean;
  pointsPerReferral: number;
  bonusUsdtPerReferral: number;
  redeemPointsCost: number;
  redeemBonusUsdt: number;
  referralPromoText: string;
  offerActive: boolean;
  planName: string;
  billingCycleLabel: string;
  regularPriceUsd: number;
  offerPriceUsd: number;
  offerBadge: string;
  offerDescription: string;
  paymentInstructions: string;
  paymentContact: string;
  copyTradeProfitSplit: string;
  updatedByEmail: string;
  updatedAtIso: string;
  updatedAt?: unknown;
}

export type TournamentMarketScope =
  | 'ALL'
  | 'FUTURES'
  | 'SPOT'
  | 'FOREX'
  | 'BINARY_OTC'
  | 'CURRENCIES'
  | 'LOCAL_SHARES';
export type TournamentTradingType = 'ALL' | 'MANUAL_ONLY' | 'BOT_ONLY';
export type TournamentScoringMetric = 'ROI_PCT' | 'NET_PNL' | 'WIN_RATE';
export type TournamentStatus = 'UPCOMING' | 'ACTIVE' | 'ENDED';

export interface TournamentRecord {
  tournamentId: string;
  hostUid: string;
  hostName: string;
  isOfficial: boolean;
  title: string;
  description: string;
  mode: Mode;
  marketScope: TournamentMarketScope;
  tradingType?: TournamentTradingType;
  scoringMetric: TournamentScoringMetric;
  status: TournamentStatus;
  prizeLabel: string;
  maxParticipants: number;
  participantCount: number;
  minTradesToQualify: number;
  startAtIso: string;
  endAtIso: string;
  winnerUid: string;
  winnerName: string;
  isPublic: boolean;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TournamentEntryRecord {
  entryUid: string;
  tournamentId: string;
  uid: string;
  displayName: string;
  isPublic: boolean;
  joinedAtIso: string;
  baselineRealizedPnl: number;
  baselineTradesCount: number;
  baselineWinCount: number;
  baselineLossCount: number;
  capitalBase: number;
  realizedPnl: number;
  roiPercent: number;
  winRate: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  activeBotsCount: number;
  bestPair: string;
  lastSyncedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RankedTournamentEntry extends TournamentEntryRecord {
  rank: number;
  isQualified: boolean;
}
