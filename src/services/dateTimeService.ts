import { BotModel } from '../types/trading';

export const SRI_LANKA_TIME_ZONE = 'Asia/Colombo';
export const SRI_LANKA_OFFSET_LABEL = 'UTC+5:30';
export const SRI_LANKA_LABEL = 'Asia/Colombo (UTC+5:30)';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_NO_TZ_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

export function parseUtcDate(value?: string | number | Date | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? new Date(value.getTime()) : null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;

  // Reject bare time-only legacy strings such as "10:00:00" or labels like "Just now"
  if (/^\d{1,2}:\d{2}(:\d{2})?(\s?[AP]M)?$/i.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (DATE_ONLY_RE.test(trimmed)) {
    candidate = `${trimmed}T00:00:00.000Z`;
  } else if (ISO_NO_TZ_RE.test(trimmed)) {
    candidate = `${trimmed.replace(' ', 'T')}Z`;
  }

  const ms = Date.parse(candidate);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d : null;
}

export function toUtcIso(
  value?: string | number | Date | null,
  fallback?: string
): string | undefined {
  const parsed = parseUtcDate(value);
  if (parsed) return parsed.toISOString();
  return fallback;
}

export function ensureUtcIso(
  value?: string | number | Date | null,
  fallbackDate: Date = new Date()
): string {
  return toUtcIso(value) ?? fallbackDate.toISOString();
}

export interface ColomboFormatOptions {
  includeSeconds?: boolean;
  includeOffset?: boolean;
  fallback?: string;
}

export function formatColomboDateTime(
  value?: string | number | Date | null,
  options: ColomboFormatOptions = {}
): string {
  const { includeSeconds = true, includeOffset = false, fallback = '—' } = options;
  const parsed = parseUtcDate(value);
  if (!parsed) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  }

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: SRI_LANKA_TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: true,
  });

  const formatted = formatter
    .format(parsed)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());

  return includeOffset ? `${formatted} (${SRI_LANKA_OFFSET_LABEL})` : formatted;
}

export function formatColomboTime(
  value?: string | number | Date | null,
  options: { includeSeconds?: boolean; fallback?: string } = {}
): string {
  const { includeSeconds = true, fallback = '—' } = options;
  const parsed = parseUtcDate(value);
  if (!parsed) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  }

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: SRI_LANKA_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: true,
  });

  return formatter.format(parsed).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

export function getColomboDateKey(value: string | number | Date = new Date()): string {
  const parsed = parseUtcDate(value) ?? new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SRI_LANKA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getLatestTimestampIso(
  ...candidates: Array<string | number | Date | null | undefined>
): string | undefined {
  let bestMs = -Infinity;
  let bestIso: string | undefined;
  for (const item of candidates) {
    const parsed = parseUtcDate(item);
    if (!parsed) continue;
    const ms = parsed.getTime();
    if (ms > bestMs) {
      bestMs = ms;
      bestIso = parsed.toISOString();
    }
  }
  return bestIso;
}

export function getBotStartedAtIso(
  bot: Pick<BotModel, 'status' | 'createdTime' | 'startedAt'>
): string | undefined {
  const explicit = toUtcIso(bot.startedAt);
  if (explicit) return explicit;
  if (bot.status === 'RUNNING') {
    return toUtcIso(bot.createdTime);
  }
  return undefined;
}

export function getBotLastActivityIso(
  bot: Pick<
    BotModel,
    | 'createdTime'
    | 'startedAt'
    | 'lastActivityAt'
    | 'lastExecutionTimestamp'
    | 'logs'
    | 'openPosition'
    | 'futuresPosition'
  >
): string | undefined {
  const latestLogTs = Array.isArray(bot.logs) && bot.logs.length > 0 ? bot.logs[0]?.timestamp : undefined;
  return getLatestTimestampIso(
    bot.lastActivityAt,
    bot.lastExecutionTimestamp,
    bot.openPosition?.openedAt,
    bot.futuresPosition?.openedAt,
    latestLogTs,
    bot.startedAt,
    bot.createdTime
  );
}
