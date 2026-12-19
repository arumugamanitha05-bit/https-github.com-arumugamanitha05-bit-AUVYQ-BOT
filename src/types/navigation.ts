import { Mode } from './trading';

export type BotSubMode = 'PAPER' | 'DEMO' | 'LIVE' | 'HISTORY';

export type SidebarSectionId =
  | 'dashboard'
  | 'wallet'
  | 'crypto-futures'
  | 'crypto-spot'
  | 'bot-maintenance'
  | 'coin-scanner-bot'
  | 'mt5'
  | 'quotex'
  | 'pocket-option'
  | 'ai-assistant'
  | 'learning'
  | 'settings'
  | 'help-support'
  | 'profit'
  | 'strategy-effectiveness'
  | 'community-feed'
  | 'tournaments'
  | 'super-admin-users'
  | 'super-admin-offers';

export type ExternalPlatformId = 'MT5' | 'QUOTEX' | 'POCKET_OPTION';

export interface ExternalTradeRecord {
  id: string;
  platform: ExternalPlatformId;
  mode: Mode;
  pair: string;
  direction: 'BUY' | 'SELL' | 'CALL' | 'PUT';
  amount: number; // Stake USD (Binary) or Margin USD (MT5)
  lotSize?: number; // MT5 only
  leverage?: number; // MT5 only
  payoutPercent?: number; // Binary only (e.g. 88)
  expirySeconds?: number; // Binary only (e.g. 60, 120, 300)
  entryPrice: number;
  currentPrice?: number;
  exitPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  status: 'OPEN' | 'SETTLED';
  outcome?: 'WIN' | 'LOSS' | 'DRAW';
  pnl: number;
  openedAt: string;
  expiresAt?: string;
  closedAt?: string;
  strategyTag?: string;
  notes?: string;
  remotePositionId?: string;
  executionVenue?: string;
}

export type Mt5BridgeType = 'METAAPI' | 'EA_WEBHOOK';

export interface ExternalPlatformConnectionConfig {
  serverName?: string;
  loginId?: string;
  accountLabel?: string;
  webhookUrl?: string;
  bridgeType?: Mt5BridgeType;
  metaApiAccountId?: string;
  metaApiRegion?: string;
  symbolSuffix?: string;
  brokerConnected?: boolean;
  autoSignalEnabled?: boolean;
  defaultRiskUsd?: number;
  defaultExpirySeconds?: number;
  defaultLotSize?: number;
}

export interface PlatformModeBalances {
  PAPER: number;
  DEMO: number;
  LIVE: number;
}

export interface ExternalPlatformsState {
  balances: Record<ExternalPlatformId, PlatformModeBalances>;
  configs: Record<ExternalPlatformId, Record<Mode, ExternalPlatformConnectionConfig>>;
  trades: ExternalTradeRecord[];
}
