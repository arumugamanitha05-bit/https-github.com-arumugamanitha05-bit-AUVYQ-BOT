import { ExchangeKeyConfig, ExchangeLiveAccountSummary, OrderSide, OrderType } from '../types/trading';
import { getOptionalFirebaseAuthHeaders } from './firebase';

export interface RealOrderExecutionResponse {
  exchangeOrderId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  status: 'FILLED' | 'OPEN';
  executedQty: number;
  executedPrice: number;
  cummulativeQuoteQty: number;
  fee: number;
  feeAsset: string;
  executionVenue: string;
}

/**
 * Returns true only when an ExchangeKeyConfig holds actual non-masked API credentials
 * (rejects legacy dummy placeholders like "vmPU...9kL2" or "••••••").
 */
export function hasRealExchangeCredentials(keyConfig?: ExchangeKeyConfig | null): boolean {
  if (!keyConfig || !keyConfig.isConnected) return false;
  const k = (keyConfig.apiKey || '').trim();
  const s = (keyConfig.apiSecret || '').trim();
  if (k.length < 16 || s.length < 16) return false;
  if (k.includes('...') || s.includes('••')) return false;
  return true;
}

/**
 * Resolves available USDT margin for real DEMO/LIVE Futures execution.
 * Prefers the live wallet balance when positive (so post-entry deductions apply immediately),
 * and falls back to the key's last synced Futures USDT balance when the merged wallet is empty/0.
 */
export function resolveRealExchangeFuturesMargin(
  keyConfig: ExchangeKeyConfig | null | undefined,
  walletAvailableUsdt: number | undefined
): number {
  const walletAmt =
    typeof walletAvailableUsdt === 'number' && Number.isFinite(walletAvailableUsdt)
      ? walletAvailableUsdt
      : 0;
  if (walletAmt > 0) return walletAmt;
  const syncedFut =
    keyConfig &&
    typeof keyConfig.lastSyncedFuturesUsdt === 'number' &&
    Number.isFinite(keyConfig.lastSyncedFuturesUsdt)
      ? keyConfig.lastSyncedFuturesUsdt
      : 0;
  if (syncedFut > 0) return syncedFut;
  return 0;
}

export function maskApiKeyForDisplay(apiKey: string): string {
  const k = (apiKey || '').trim();
  if (!k) return '';
  if (k.length <= 10) return '••••••';
  return `${k.substring(0, 6)}...${k.substring(k.length - 4)}`;
}

export async function fetchRealExchangeAccount(
  keyConfig: ExchangeKeyConfig
): Promise<ExchangeLiveAccountSummary> {
  const authHeaders = await getOptionalFirebaseAuthHeaders();
  const res = await fetch('/api/exchange/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      exchangeId: keyConfig.exchangeId,
      apiKey: keyConfig.apiKey.trim(),
      apiSecret: keyConfig.apiSecret.trim(),
      isTestnet: Boolean(keyConfig.isTestnet),
      marketType: keyConfig.marketType || 'BOTH',
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json?.error || `Failed to verify ${keyConfig.exchangeId.toUpperCase()} API credentials.`);
  }
  return json.data as ExchangeLiveAccountSummary;
}

export async function fetchServerOutboundIp(): Promise<string | null> {
  try {
    const authHeaders = await getOptionalFirebaseAuthHeaders();
    const res = await fetch('/api/exchange/outbound-ip', {
      headers: { ...authHeaders },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => ({}));
    return typeof json?.ip === 'string' && json.ip.trim() ? json.ip.trim() : null;
  } catch {
    return null;
  }
}

export async function submitRealExchangeOrder(
  keyConfig: ExchangeKeyConfig,
  params: {
    symbol: string;
    side: OrderSide;
    type: OrderType;
    marketType?: 'SPOT' | 'FUTURES';
    quantity?: number;
    quoteOrderQty?: number;
    price?: number;
    leverage?: number;
    marginType?: 'CROSS' | 'ISOLATED';
    reduceOnly?: boolean;
    positionSide?: 'LONG' | 'SHORT';
  }
): Promise<RealOrderExecutionResponse> {
  const authHeaders = await getOptionalFirebaseAuthHeaders();
  const res = await fetch('/api/exchange/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      exchangeId: keyConfig.exchangeId,
      apiKey: keyConfig.apiKey.trim(),
      apiSecret: keyConfig.apiSecret.trim(),
      isTestnet: Boolean(keyConfig.isTestnet),
      marketType: params.marketType || 'SPOT',
      spotBaseUrl: keyConfig.spotBaseUrl,
      futuresBaseUrl: keyConfig.futuresBaseUrl,
      leverage: params.leverage,
      marginType: params.marginType,
      reduceOnly: params.reduceOnly,
      positionSide: params.positionSide,
      symbol: params.symbol,
      side: params.side,
      type: params.type === 'LIMIT' ? 'LIMIT' : 'MARKET',
      quantity: params.quantity,
      quoteOrderQty: params.quoteOrderQty,
      price: params.price,
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json?.error || `Exchange rejected ${params.side} order for ${params.symbol}.`);
  }
  return json.data as RealOrderExecutionResponse;
}

export async function cancelRealExchangeOrder(
  keyConfig: ExchangeKeyConfig,
  symbol: string,
  orderId: string,
  marketType: 'SPOT' | 'FUTURES' = 'SPOT'
): Promise<void> {
  const authHeaders = await getOptionalFirebaseAuthHeaders();
  const res = await fetch('/api/exchange/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      exchangeId: keyConfig.exchangeId,
      apiKey: keyConfig.apiKey.trim(),
      apiSecret: keyConfig.apiSecret.trim(),
      isTestnet: Boolean(keyConfig.isTestnet),
      marketType,
      spotBaseUrl: keyConfig.spotBaseUrl,
      futuresBaseUrl: keyConfig.futuresBaseUrl,
      symbol,
      orderId,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) {
    throw new Error(json?.error || 'Failed to cancel real exchange order.');
  }
}
