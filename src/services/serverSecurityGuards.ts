import crypto from 'crypto';
import dns from 'dns';
import net from 'net';

/**
 * Normalizes and checks whether an IPv4 or IPv6 address is publicly routable.
 * Blocks loopback, RFC1918 private networks, link-local / cloud metadata (169.254.0.0/16),
 * CGNAT (100.64.0.0/10), multicast, reserved, and IPv4-mapped IPv6 equivalents.
 */
export function isSafePublicIp(rawIp: string): boolean {
  const ip = String(rawIp || '').trim().split('%')[0].toLowerCase();
  const ipVer = net.isIP(ip);
  if (ipVer === 0) return false;

  if (ipVer === 4) {
    const parts = ip.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return false;
    }
    const [a, b, c] = parts;
    if (a === 0) return false; // 0.0.0.0/8 ("this network")
    if (a === 10) return false; // 10.0.0.0/8 (RFC1918)
    if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return false; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return false; // 169.254.0.0/16 (link-local / cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12 (RFC1918)
    if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24
    if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
    if (a === 192 && b === 168) return false; // 192.168.0.0/16 (RFC1918)
    if (a === 198 && (b === 18 || b === 19)) return false; // Benchmarking 198.18.0.0/15
    if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
    if (a >= 224) return false; // Multicast (224+) and Reserved (240+)
    return true;
  }

  // IPv6 checks
  if (ip === '::' || ip === '::1') return false;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return false; // Unique local fc00::/7
  if (/^fe[89ab][0-9a-f]:/i.test(ip) || /^fe[89ab][0-9a-f]$/i.test(ip)) return false; // Link-local fe80::/10
  if (ip.startsWith('ff')) return false; // Multicast
  if (ip.startsWith('100::')) return false; // Discard-Only
  if (ip.startsWith('2001:db8:') || ip.startsWith('2001:0db8:')) return false; // Documentation

  // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isSafePublicIp(mapped);
    }
    const hexGroups = mapped.split(':');
    if (hexGroups.length === 2) {
      const hi = parseInt(hexGroups[0], 16);
      const lo = parseInt(hexGroups[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isSafePublicIp(ipv4);
      }
    }
    return false;
  }

  return true;
}

/**
 * Validates HTTP(S) URL syntax and blocks localhost, private hostnames,
 * and alternative IP notations (decimal/hex/octal IPs) before any DNS lookup.
 */
export function isSafePublicHttpUrlSyntax(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (
      host === 'localhost' ||
      host === 'localhost.localdomain' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.arpa')
    ) {
      return false;
    }

    // If hostname is a literal IP, verify it strictly
    if (net.isIP(host) !== 0) {
      return isSafePublicIp(host);
    }

    // Reject single-integer decimal/hex hostnames (e.g., 2130706433 or 0x7f000001)
    if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
      return false;
    }

    // Reject non-canonical IPv4-like labels containing hex/octal segments (e.g. 0177.0.0.1 or 0x7f.1)
    const labels = host.split('.');
    if (labels.every((l) => /^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(l))) {
      return false;
    }

    return host.includes('.');
  } catch {
    return false;
  }
}

export async function isSafePublicHttpUrlWithDns(rawUrl: string): Promise<boolean> {
  if (!isSafePublicHttpUrlSyntax(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (net.isIP(host) !== 0) {
      return isSafePublicIp(host);
    }
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((rec) => isSafePublicIp(rec.address));
  } catch {
    return false;
  }
}

/**
 * Fetches a public HTTP(S) page safely with pre-flight DNS IP validation
 * and manual redirect hop checks so 30x redirects cannot pivot to internal hosts.
 */
export async function safePublicFetchHtml(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxRedirects?: number;
    maxBytes?: number;
    headers?: Record<string, string>;
  }
): Promise<{ ok: boolean; status: number; finalUrl: string; contentType: string; text: string } | null> {
  const maxRedirects = options?.maxRedirects ?? 3;
  const maxBytes = options?.maxBytes ?? 2 * 1024 * 1024;
  const timeoutMs = options?.timeoutMs ?? 7000;
  let currentUrl = String(rawUrl || '').trim();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const isSafe = await isSafePublicHttpUrlWithDns(currentUrl);
    if (!isSafe) return null;

    const resp = await fetch(currentUrl, {
      headers: options?.headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location || hop === maxRedirects) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok) {
      return { ok: false, status: resp.status, finalUrl: currentUrl, contentType, text: '' };
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    const bounded = buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf;
    return {
      ok: true,
      status: resp.status,
      finalUrl: currentUrl,
      contentType,
      text: bounded.toString('utf-8'),
    };
  }
  return null;
}

/**
 * Constant-time SHA-256 comparison for webhook secrets.
 * Rejects empty, unset, or short (< 16 char) configured secrets fail-closed.
 */
export function verifyWebhookSecretTimingSafe(
  configuredSecret: string | undefined | null,
  providedSecret: string | undefined | null
): boolean {
  const configured = typeof configuredSecret === 'string' ? configuredSecret.trim() : '';
  const provided = typeof providedSecret === 'string' ? providedSecret.trim() : '';
  if (configured.length < 16 || provided.length < 16) return false;
  const a = crypto.createHash('sha256').update(configured, 'utf8').digest();
  const b = crypto.createHash('sha256').update(provided, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies file header magic bytes match the allowed extension before writing uploads to disk.
 */
export function matchesMediaMagicBytes(ext: string, buf: Buffer): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  const e = ext.toLowerCase();
  if (e === 'png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (e === 'jpg' || e === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (e === 'gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (e === 'webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (e === 'pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (e === 'webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (e === 'mp4' || e === 'mov' || e === 'm4v') {
    return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

export interface ExchangeOrderGuardResult {
  ok: boolean;
  error?: string;
}

export function validateExchangeOrderNumbers(params: {
  symbol: string;
  type: 'MARKET' | 'LIMIT';
  quantity?: number;
  quoteOrderQty?: number;
  price?: number;
  leverage?: number;
  isFuturesOrder?: boolean;
}): ExchangeOrderGuardResult {
  const cleanSym = String(params.symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(cleanSym)) {
    return { ok: false, error: 'Invalid trading symbol format.' };
  }
  if (params.quantity !== undefined) {
    if (!Number.isFinite(params.quantity) || params.quantity <= 0 || params.quantity > 1e8) {
      return { ok: false, error: 'Order quantity must be a positive finite number.' };
    }
  }
  if (params.quoteOrderQty !== undefined) {
    if (!Number.isFinite(params.quoteOrderQty) || params.quoteOrderQty <= 0 || params.quoteOrderQty > 1_000_000) {
      return { ok: false, error: 'Quote order amount must be between $0 and $1,000,000 USDT.' };
    }
  }
  if (params.type === 'LIMIT') {
    if (params.price === undefined || !Number.isFinite(params.price) || params.price <= 0 || params.price > 1e8) {
      return { ok: false, error: 'LIMIT orders require a positive finite price.' };
    }
    if (params.quantity === undefined) {
      return { ok: false, error: 'LIMIT orders require a positive finite quantity.' };
    }
  } else if (params.quantity === undefined && params.quoteOrderQty === undefined) {
    return { ok: false, error: 'Order requires a positive quantity or quoteOrderQty.' };
  }
  if (params.isFuturesOrder && params.leverage !== undefined) {
    if (!Number.isFinite(params.leverage) || params.leverage < 1 || params.leverage > 50) {
      return { ok: false, error: 'Futures leverage must be between 1x and 50x.' };
    }
  }
  return { ok: true };
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(private readonly maxEntries = 2000) {}

  check(key: string, maxRequests: number, windowMs: number, nowMs = Date.now()): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const cutoff = nowMs - windowMs;
    const prev = this.buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxRequests) {
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.buckets.set(key, active);
      return { allowed: false, retryAfterSec };
    }
    active.push(nowMs);
    if (this.buckets.size > this.maxEntries) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey) this.buckets.delete(firstKey);
    }
    this.buckets.set(key, active);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export function encryptVaultPayload(plaintext: string, key: Buffer): string {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('Vault key must be 32 bytes (AES-256-GCM).');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

export function decryptVaultPayload(rawEnvelope: string, key: Buffer): string | null {
  if (!Buffer.isBuffer(key) || key.length !== 32) return null;
  try {
    const parsed = JSON.parse(rawEnvelope);
    if (!parsed || parsed.v !== 1 || parsed.alg !== 'aes-256-gcm') return null;
    const iv = Buffer.from(String(parsed.iv || ''), 'base64');
    const tag = Buffer.from(String(parsed.tag || ''), 'base64');
    const data = Buffer.from(String(parsed.data || ''), 'base64');
    if (iv.length !== 12 || tag.length !== 16 || data.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function validateExchangeId(rawExchangeId: unknown): 'binance' | 'bybit' | null {
  const normalized = String(rawExchangeId ?? 'binance').trim().toLowerCase();
  if (normalized === 'binance' || normalized === 'bybit') return normalized;
  return null;
}

export interface BybitFillDerivationResult {
  status: 'FILLED' | 'OPEN';
  executedQty: number;
  executedPrice: number;
  cummulativeQuoteQty: number;
  fee: number;
}

/**
 * Resolves actual executed quantity, price, quote notional, and fee for a Bybit v5 order
 * using realtime query results when present and live ticker/request fallbacks for MARKET orders.
 */
export function resolveBybitOrderFillSummary(params: {
  orderType: 'MARKET' | 'LIMIT';
  side: 'BUY' | 'SELL';
  isFuturesOrder: boolean;
  requestedQty?: number;
  requestedQuoteQty?: number;
  requestedPrice?: number;
  realtimeRow?: {
    avgPrice?: string | number;
    price?: string | number;
    cumExecQty?: string | number;
    cumExecValue?: string | number;
    cumExecFee?: string | number;
    orderStatus?: string;
  } | null;
  fallbackTickerPrice?: number;
}): BybitFillDerivationResult {
  const feeRate = params.isFuturesOrder ? 0.0005 : 0.001;
  const row = params.realtimeRow || {};
  const rtAvgPx = Number(row.avgPrice || 0);
  const rtLimitPx = Number(row.price || 0);
  const rtExecQty = Number(row.cumExecQty || 0);
  const rtExecVal = Number(row.cumExecValue || 0);
  const rtExecFee = Number(row.cumExecFee || 0);
  const rtStatusUpper = String(row.orderStatus || '').trim().toUpperCase();

  let executedPrice =
    Number.isFinite(rtAvgPx) && rtAvgPx > 0
      ? rtAvgPx
      : Number.isFinite(params.fallbackTickerPrice) && (params.fallbackTickerPrice || 0) > 0
      ? Number(params.fallbackTickerPrice)
      : Number.isFinite(params.requestedPrice) && (params.requestedPrice || 0) > 0
      ? Number(params.requestedPrice)
      : Number.isFinite(rtLimitPx) && rtLimitPx > 0
      ? rtLimitPx
      : 0;

  let executedQty =
    Number.isFinite(rtExecQty) && rtExecQty > 0
      ? rtExecQty
      : Number.isFinite(params.requestedQty) && (params.requestedQty || 0) > 0
      ? Number(params.requestedQty)
      : 0;

  if (
    executedQty <= 0 &&
    !params.isFuturesOrder &&
    params.side === 'BUY' &&
    Number.isFinite(params.requestedQuoteQty) &&
    (params.requestedQuoteQty || 0) > 0 &&
    executedPrice > 0
  ) {
    executedQty = Number(((params.requestedQuoteQty || 0) / executedPrice).toFixed(8));
  }

  let cummulativeQuoteQty =
    Number.isFinite(rtExecVal) && rtExecVal > 0
      ? rtExecVal
      : executedQty > 0 && executedPrice > 0
      ? Number((executedQty * executedPrice).toFixed(8))
      : Number.isFinite(params.requestedQuoteQty) && (params.requestedQuoteQty || 0) > 0
      ? Number(params.requestedQuoteQty)
      : 0;

  if (executedPrice <= 0 && cummulativeQuoteQty > 0 && executedQty > 0) {
    executedPrice = Number((cummulativeQuoteQty / executedQty).toFixed(8));
  }

  const fee =
    Number.isFinite(rtExecFee) && rtExecFee > 0
      ? rtExecFee
      : Number((cummulativeQuoteQty * feeRate).toFixed(8));

  const status: 'FILLED' | 'OPEN' =
    rtStatusUpper === 'FILLED' || (params.orderType === 'MARKET' && rtStatusUpper !== 'NEW')
      ? 'FILLED'
      : 'OPEN';

  return {
    status,
    executedQty,
    executedPrice,
    cummulativeQuoteQty,
    fee,
  };
}

export class IdempotencyReplayCache {
  private entries = new Map<string, number>();

  constructor(private readonly maxEntries = 2000) {}

  /**
   * Returns true if key was already seen within ttlMs (replay/duplicate),
   * or false after recording it as freshly seen.
   */
  hasOrRecord(key: string, ttlMs = 10 * 60_000, nowMs = Date.now()): boolean {
    const clean = String(key || '').trim();
    if (!clean) return false;
    const prev = this.entries.get(clean);
    if (prev !== undefined && nowMs - prev < ttlMs) {
      return true;
    }
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }
    this.entries.set(clean, nowMs);
    return false;
  }
}

