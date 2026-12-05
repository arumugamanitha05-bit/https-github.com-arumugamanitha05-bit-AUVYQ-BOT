import { auth } from './firebase';
import {
  BotModel,
  DailyLossProtection,
  ExchangeKeyConfig,
  Mode,
  Order,
  UserProfile,
  WalletAccount,
} from '../types/trading';

export type ServerRunnerModeStatus = 'SERVER_RUNNING' | 'BROWSER_STANDBY' | 'PAUSED';

export interface ServerRunnerEventLog {
  id: string;
  timestamp: string;
  summary: string;
}

export interface ServerRunnerProfilePatch {
  paperBalance?: number;
  futuresPaperBalance?: number;
  demoBalance?: number;
  liveBalance?: number;
  wallets?: Partial<Record<Mode, WalletAccount>>;
  spotHoldings?: Partial<Record<Mode, Record<string, any>>>;
  dailyLossProtection?: DailyLossProtection;
}

export interface ServerRunnerClientState {
  enabled: boolean;
  forceAlwaysServer: boolean;
  modeStatus: ServerRunnerModeStatus;
  runningBotsCount: number;
  serverRevision: number;
  serverTickCount: number;
  serverTradesExecuted: number;
  lastExecutedAt: string | null;
  lastClientSyncAt: number;
  recentServerEvents: ServerRunnerEventLog[];
  bots: BotModel[];
  orders: Order[];
  profilePatch: ServerRunnerProfilePatch;
}

export interface ServerRunnerStatusSummary {
  enabled: boolean;
  forceAlwaysServer: boolean;
  modeStatus: ServerRunnerModeStatus;
  runningBotsCount: number;
  serverRevision: number;
  serverTickCount: number;
  serverTradesExecuted: number;
  lastExecutedAt: string | null;
  lastClientSyncAt: number;
  recentServerEvents: ServerRunnerEventLog[];
}

export interface ServerRunnerStatusResponse {
  success: boolean;
  status: string;
  mode: string;
  uptimeSeconds: number;
  tickCount: number;
  activeSessionsCount?: number;
  evaluatingUsersCount?: number;
  serverTimestamp: string;
  userRunner?: ServerRunnerStatusSummary;
}

async function getIdTokenOrNull(): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function fetchServerAutoRunnerStatus(): Promise<ServerRunnerStatusResponse | null> {
  try {
    const token = await getIdTokenOrNull();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch('/api/runner/status', { headers });
    if (!res.ok) return null;
    return (await res.json()) as ServerRunnerStatusResponse;
  } catch {
    return null;
  }
}

export async function fetchServerAutoRunnerState(): Promise<{
  hasSession: boolean;
  state?: ServerRunnerClientState;
} | null> {
  try {
    const token = await getIdTokenOrNull();
    if (!token) return null;
    const res = await fetch('/api/runner/state', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success) return null;
    return {
      hasSession: Boolean(data.hasSession),
      state: data.state as ServerRunnerClientState | undefined,
    };
  } catch {
    return null;
  }
}

export async function syncServerAutoRunner(params: {
  clientVisible: boolean;
  autoTradeEnabled: boolean;
  enabled?: boolean;
  forceAlwaysServer?: boolean;
  knownServerRevision?: number;
  syncReason?: 'HEARTBEAT' | 'VISIBILITY_HIDE' | 'USER_ACTION';
  bots: BotModel[];
  orders: Order[];
  profile: UserProfile;
  exchangeKeys: ExchangeKeyConfig[];
  keepalive?: boolean;
  cachedToken?: string | null;
}): Promise<{
  success: boolean;
  serverRevision?: number;
  needsClientPull?: boolean;
  modeStatus?: ServerRunnerModeStatus;
} | null> {
  try {
    const token = params.cachedToken || (await getIdTokenOrNull());
    if (!token) return null;

    const payload = {
      clientVisible: params.clientVisible,
      autoTradeEnabled: params.autoTradeEnabled,
      enabled: params.enabled,
      forceAlwaysServer: params.forceAlwaysServer,
      knownServerRevision: params.knownServerRevision,
      syncReason: params.syncReason,
      bots: (params.bots || []).slice(0, 80),
      orders: (params.orders || []).slice(0, 350),
      profile: params.profile,
      exchangeKeys: params.exchangeKeys || [],
    };

    const res = await fetch('/api/runner/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      keepalive: Boolean(params.keepalive),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function toggleServerAutoRunner(params: {
  enabled?: boolean;
  forceAlwaysServer?: boolean;
}): Promise<{
  success: boolean;
  state?: ServerRunnerStatusSummary;
} | null> {
  try {
    const token = await getIdTokenOrNull();
    if (!token) return null;
    const res = await fetch('/api/runner/toggle', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
