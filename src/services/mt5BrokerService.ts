export type Mt5MetaApiRegion =
  | 'new-york'
  | 'london'
  | 'singapore'
  | 'tokyo'
  | 'frankfurt'
  | 'vint-hill'
  | 'agilium';

export const ALLOWED_METAAPI_REGIONS: ReadonlyArray<{ id: Mt5MetaApiRegion; label: string }> = [
  { id: 'london', label: 'London (EU/UK Brokers)' },
  { id: 'new-york', label: 'New York (US/Global)' },
  { id: 'singapore', label: 'Singapore (Asia/Exness/XM)' },
  { id: 'frankfurt', label: 'Frankfurt (EU)' },
  { id: 'tokyo', label: 'Tokyo (JP/Asia)' },
  { id: 'vint-hill', label: 'Vint Hill (US-East)' },
  { id: 'agilium', label: 'Default Global' },
];

const REGION_SET = new Set<string>(ALLOWED_METAAPI_REGIONS.map((r) => r.id));

export function resolveMetaApiRegion(rawRegion?: string | null): Mt5MetaApiRegion {
  const clean = String(rawRegion || '').trim().toLowerCase();
  if (REGION_SET.has(clean)) {
    return clean as Mt5MetaApiRegion;
  }
  return 'singapore';
}

export function buildMetaApiClientBaseUrl(rawRegion?: string | null): string {
  const region = resolveMetaApiRegion(rawRegion);
  if (region === 'agilium') {
    return 'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai';
  }
  return `https://mt-client-api-v1.${region}.agiliumtrade.ai`;
}

export function isValidMetaApiAccountId(accountId?: string | null): boolean {
  const clean = String(accountId || '').trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(clean);
}

export function normalizeMt5BrokerSymbol(pair: string, rawSuffix?: string | null): string {
  const base = String(pair || '')
    .trim()
    .replace(/\(OTC\)/gi, '')
    .replace(/\bOTC\b/gi, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  const cleanSuffix = String(rawSuffix || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 12);
  return `${base}${cleanSuffix}`;
}

export function maskSecretPreview(secret?: string | null): string {
  const clean = String(secret || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}***`;
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

export interface Mt5OrderValidationInput {
  mode: string;
  symbol: string;
  direction: string;
  lotSize: number;
  stopLoss?: number;
  takeProfit?: number;
  symbolSuffix?: string;
}

export interface Mt5OrderValidated {
  ok: true;
  mode: 'DEMO' | 'LIVE';
  symbol: string;
  actionType: 'ORDER_TYPE_BUY' | 'ORDER_TYPE_SELL';
  direction: 'BUY' | 'SELL';
  volume: number;
  stopLoss?: number;
  takeProfit?: number;
}

export function validateMt5OrderInput(
  input: Mt5OrderValidationInput
): Mt5OrderValidated | { ok: false; error: string } {
  const modeUpper = String(input.mode || '').trim().toUpperCase();
  if (modeUpper !== 'DEMO' && modeUpper !== 'LIVE') {
    return { ok: false, error: 'Broker execution endpoint only handles DEMO or LIVE modes.' };
  }

  const brokerSymbol = normalizeMt5BrokerSymbol(input.symbol, input.symbolSuffix);
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(brokerSymbol)) {
    return { ok: false, error: 'Invalid MT5 instrument symbol format.' };
  }

  const dirUpper = String(input.direction || '').trim().toUpperCase();
  if (dirUpper !== 'BUY' && dirUpper !== 'SELL') {
    return { ok: false, error: 'Order direction must be BUY or SELL.' };
  }

  const volume = Number(input.lotSize);
  if (!Number.isFinite(volume) || volume < 0.01 || volume > 100) {
    return { ok: false, error: 'MT5 lot size must be between 0.01 and 100 lots.' };
  }
  const roundedVol = Math.round(volume * 100) / 100;

  let stopLoss: number | undefined;
  if (input.stopLoss !== undefined && input.stopLoss !== null) {
    const sl = Number(input.stopLoss);
    if (!Number.isFinite(sl) || sl <= 0 || sl > 1_000_000) {
      return { ok: false, error: 'Invalid stopLoss price.' };
    }
    stopLoss = sl;
  }

  let takeProfit: number | undefined;
  if (input.takeProfit !== undefined && input.takeProfit !== null) {
    const tp = Number(input.takeProfit);
    if (!Number.isFinite(tp) || tp <= 0 || tp > 1_000_000) {
      return { ok: false, error: 'Invalid takeProfit price.' };
    }
    takeProfit = tp;
  }

  return {
    ok: true,
    mode: modeUpper,
    symbol: brokerSymbol,
    actionType: dirUpper === 'BUY' ? 'ORDER_TYPE_BUY' : 'ORDER_TYPE_SELL',
    direction: dirUpper,
    volume: roundedVol,
    stopLoss,
    takeProfit,
  };
}

export function buildMetaApiTradePayload(
  order: Mt5OrderValidated,
  comment = 'AUVYQ-MT5-BOT'
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    actionType: order.actionType,
    symbol: order.symbol,
    volume: order.volume,
    comment: String(comment || 'AUVYQ-MT5-BOT').slice(0, 31),
  };
  if (order.stopLoss !== undefined) payload.stopLoss = order.stopLoss;
  if (order.takeProfit !== undefined) payload.takeProfit = order.takeProfit;
  return payload;
}

export function buildEaWebhookOrderPayload(params: {
  action: 'OPEN' | 'CLOSE' | 'PING';
  mode: 'DEMO' | 'LIVE';
  symbol?: string;
  direction?: 'BUY' | 'SELL';
  lotSize?: number;
  stopLoss?: number;
  takeProfit?: number;
  positionId?: string;
  serverName?: string;
  loginId?: string;
}): Record<string, unknown> {
  return {
    source: 'AUVYQ_MT5_BRIDGE',
    action: params.action,
    mode: params.mode,
    symbol: params.symbol,
    direction: params.direction,
    lots: params.lotSize,
    sl: params.stopLoss,
    tp: params.takeProfit,
    positionId: params.positionId,
    serverName: params.serverName,
    loginId: params.loginId,
    timestamp: new Date().toISOString(),
  };
}
