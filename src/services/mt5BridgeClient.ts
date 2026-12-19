import { auth } from './firebase';
import { Mt5BridgeType } from '../types/navigation';

export interface Mt5BrokerModeStatus {
  mode: 'DEMO' | 'LIVE';
  connected: boolean;
  bridgeType: Mt5BridgeType;
  region?: string;
  accountId?: string;
  serverName?: string;
  loginId?: string;
  symbolSuffix?: string;
  hasMetaApiToken?: boolean;
  metaApiTokenPreview?: string;
  webhookUrlPreview?: string;
  hasWebhookSecret?: boolean;
  balance?: number;
  equity?: number;
  freeMargin?: number;
  leverage?: number;
  currency?: string;
  lastSyncedAt?: number;
  lastError?: string;
}

export interface Mt5StatusResponse {
  success: boolean;
  serverDefaultTokenConfigured?: boolean;
  demo?: Mt5BrokerModeStatus;
  live?: Mt5BrokerModeStatus;
  error?: string;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // ignore auth token fetch error
  }
  return headers;
}

export async function fetchMt5BridgeStatus(): Promise<Mt5StatusResponse> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/mt5/status', { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: json?.error || `HTTP ${res.status}` };
    }
    return json as Mt5StatusResponse;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function connectMt5Bridge(params: {
  mode: 'DEMO' | 'LIVE';
  bridgeType: Mt5BridgeType;
  region?: string;
  accountId?: string;
  metaApiToken?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  serverName?: string;
  loginId?: string;
  symbolSuffix?: string;
}): Promise<{
  success: boolean;
  status?: Mt5BrokerModeStatus;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/mt5/connect', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || `Connection failed (HTTP ${res.status})` };
    }
    return { success: true, status: json.status as Mt5BrokerModeStatus };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function disconnectMt5Bridge(mode: 'DEMO' | 'LIVE'): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/mt5/disconnect', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode }),
    });
    const json = await res.json().catch(() => ({}));
    return { success: Boolean(res.ok && json?.success), error: json?.error };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function syncMt5Account(mode: 'DEMO' | 'LIVE'): Promise<{
  success: boolean;
  status?: Mt5BrokerModeStatus;
  positions?: Array<{
    id: string;
    symbol: string;
    type: string;
    volume: number;
    openPrice: number;
    currentPrice?: number;
    profit?: number;
    stopLoss?: number;
    takeProfit?: number;
  }>;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch(`/api/mt5/sync?mode=${encodeURIComponent(mode)}`, { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || `Sync failed (HTTP ${res.status})` };
    }
    return {
      success: true,
      status: json.status as Mt5BrokerModeStatus,
      positions: Array.isArray(json.positions) ? json.positions : [],
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function executeMt5BrokerOrder(params: {
  mode: 'DEMO' | 'LIVE';
  symbol: string;
  direction: 'BUY' | 'SELL';
  lotSize: number;
  stopLoss?: number;
  takeProfit?: number;
}): Promise<{
  success: boolean;
  executionVenue?: string;
  remotePositionId?: string;
  brokerSymbol?: string;
  balance?: number;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/mt5/order', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || `Order rejected (HTTP ${res.status})` };
    }
    return json;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function closeMt5BrokerOrder(params: {
  mode: 'DEMO' | 'LIVE';
  positionId?: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  lotSize: number;
}): Promise<{
  success: boolean;
  balance?: number;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/mt5/close', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || `Close order failed (HTTP ${res.status})` };
    }
    return json;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}
