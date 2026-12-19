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
import { ScannerSingleBotState } from './scannerSingleBotEngine';

export type ServerRunnerModeStatus = 'SERVER_RUNNING' | 'BROWSER_STANDBY' | 'PAUSED';

export interface ServerRunnerEventLog {
  id: string;
  timestamp: string;
  summary: string;
}

export interface ServerRunnerProfilePatch {
  paperBalance?: number;
  futuresPaperBalance?: number;
  futuresPaperInitialBalance?: number;
  demoBalance?: number;
  liveBalance?: number;
  wallets?: Partial<Record<Mode, WalletAccount>>;
  spotHoldings?: Partial<Record<Mode, Record<string, any>>>;
  dailyLossProtection?: DailyLossProtection;
  autoSpotPilot?: UserProfile['autoSpotPilot'];
  autoFuturesPilot?: UserProfile['autoFuturesPilot'];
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
  deletedBotIds?: string[];
  deletedOrderIds?: string[];
  historyClearedAtMap?: Partial<Record<'ALL' | Mode, number>>;
  scannerBot?: ScannerSingleBotState | null;
  scannerBotRevision?: number;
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
  activeMode?: Mode;
  enabled?: boolean;
  forceAlwaysServer?: boolean;
  knownServerRevision?: number;
  syncReason?: 'HEARTBEAT' | 'VISIBILITY_HIDE' | 'USER_ACTION';
  bots: BotModel[];
  orders: Order[];
  profile: UserProfile;
  exchangeKeys: ExchangeKeyConfig[];
  clearExchangeKeys?: boolean;
  deletedBotIds?: string[];
  deletedOrderIds?: string[];
  historyClearedAtMap?: Partial<Record<'ALL' | Mode, number>>;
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
      activeMode: params.activeMode,
      enabled: params.enabled,
      forceAlwaysServer: params.forceAlwaysServer,
      knownServerRevision: params.knownServerRevision,
      syncReason: params.syncReason,
      bots: (params.bots || []).slice(0, 80),
      orders: (params.orders || []).slice(0, 350),
      profile: params.profile,
      exchangeKeys: params.exchangeKeys || [],
      ...(params.clearExchangeKeys ? { clearExchangeKeys: true } : {}),
      ...(params.deletedBotIds && params.deletedBotIds.length > 0
        ? { deletedBotIds: params.deletedBotIds.slice(-300) }
        : {}),
      ...(params.deletedOrderIds && params.deletedOrderIds.length > 0
        ? { deletedOrderIds: params.deletedOrderIds.slice(-1500) }
        : {}),
      ...(params.historyClearedAtMap && Object.keys(params.historyClearedAtMap).length > 0
        ? { historyClearedAtMap: params.historyClearedAtMap }
        : {}),
    };

    const bodyJson = JSON.stringify(payload);
    const res = await fetch('/api/runner/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: bodyJson,
      // Chromium silently rejects keepalive requests > 64 KiB; guard at 58 KB.
      keepalive: Boolean(params.keepalive) && bodyJson.length <= 58_000,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function deleteBotsOnServerRunner(params: {
  botIds: string[];
  pauseAutoSpotPilot?: boolean;
  pauseAutoFuturesPilot?: boolean;
  cachedToken?: string | null;
}): Promise<{
  success: boolean;
  serverRevision?: number;
  removedCount?: number;
  remainingBotsCount?: number;
} | null> {
  try {
    const cleanIds = Array.from(
      new Set((params.botIds || []).filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
    ).slice(-500);
    if (cleanIds.length === 0) return null;

    const token = params.cachedToken || (await getIdTokenOrNull());
    if (!token) return null;

    const bodyJson = JSON.stringify({
      botIds: cleanIds,
      ...(params.pauseAutoSpotPilot ? { pauseAutoSpotPilot: true } : {}),
      ...(params.pauseAutoFuturesPilot ? { pauseAutoFuturesPilot: true } : {}),
    });

    const res = await fetch('/api/runner/delete-bots', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: bodyJson,
      keepalive: bodyJson.length <= 58_000,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchServerScannerBotState(cachedToken?: string | null): Promise<{
  hasScanner: boolean;
  scannerBot?: ScannerSingleBotState | null;
  scannerBotRevision?: number;
} | null> {
  try {
    const token = cachedToken || (await getIdTokenOrNull());
    if (!token) return null;
    const res = await fetch('/api/scanner-bot/state', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success) return null;
    return {
      hasScanner: Boolean(data.hasScanner),
      scannerBot: data.scannerBot as ScannerSingleBotState | null | undefined,
      scannerBotRevision: typeof data.scannerBotRevision === 'number' ? data.scannerBotRevision : 0,
    };
  } catch {
    return null;
  }
}

export async function syncServerScannerBot(params: {
  scannerBot: ScannerSingleBotState;
  clientVisible: boolean;
  knownScannerRevision?: number;
  syncReason?: 'HEARTBEAT' | 'VISIBILITY_HIDE' | 'USER_ACTION';
  keepalive?: boolean;
  cachedToken?: string | null;
}): Promise<{
  success: boolean;
  scannerBotRevision?: number;
  needsClientPull?: boolean;
} | null> {
  try {
    const token = params.cachedToken || (await getIdTokenOrNull());
    if (!token) return null;
    const res = await fetch('/api/scanner-bot/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        scannerBot: params.scannerBot,
        clientVisible: params.clientVisible,
        knownScannerRevision: params.knownScannerRevision,
        syncReason: params.syncReason || 'USER_ACTION',
      }),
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
