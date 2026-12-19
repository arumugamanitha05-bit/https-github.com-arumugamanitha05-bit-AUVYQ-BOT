import { BotModel } from '../types/trading';

export const SRI_LANKA_TIME_ZONE = 'Asia/Colombo';
export const DEFAULT_UTC_OFFSET = 'UTC+5:30';
export const SRI_LANKA_OFFSET_LABEL = 'UTC+5:30';
export const SRI_LANKA_LABEL = 'UTC+5:30';

export interface TimeZoneOption {
  id: string;
  label: string;
  shortLabel: string;
}

export const TIMEZONE_OPTIONS: TimeZoneOption[] = [
  { id: 'UTC-8:00', label: 'UTC-8:00', shortLabel: 'UTC-8:00' },
  { id: 'UTC-5:30', label: 'UTC-5:30', shortLabel: 'UTC-5:30' },
  { id: 'UTC-5:00', label: 'UTC-5:00', shortLabel: 'UTC-5:00' },
  { id: 'UTC-4:00', label: 'UTC-4:00', shortLabel: 'UTC-4:00' },
  { id: 'UTC-3:00', label: 'UTC-3:00', shortLabel: 'UTC-3:00' },
  { id: 'UTC+0:00', label: 'UTC+0:00', shortLabel: 'UTC+0:00' },
  { id: 'UTC+1:00', label: 'UTC+1:00', shortLabel: 'UTC+1:00' },
  { id: 'UTC+2:00', label: 'UTC+2:00', shortLabel: 'UTC+2:00' },
  { id: 'UTC+3:00', label: 'UTC+3:00', shortLabel: 'UTC+3:00' },
  { id: 'UTC+4:00', label: 'UTC+4:00', shortLabel: 'UTC+4:00' },
  { id: 'UTC+5:00', label: 'UTC+5:00', shortLabel: 'UTC+5:00' },
  { id: 'UTC+5:30', label: 'UTC+5:30', shortLabel: 'UTC+5:30' },
  { id: 'UTC+6:00', label: 'UTC+6:00', shortLabel: 'UTC+6:00' },
  { id: 'UTC+7:00', label: 'UTC+7:00', shortLabel: 'UTC+7:00' },
  { id: 'UTC+8:00', label: 'UTC+8:00', shortLabel: 'UTC+8:00' },
  { id: 'UTC+9:00', label: 'UTC+9:00', shortLabel: 'UTC+9:00' },
  { id: 'UTC+10:00', label: 'UTC+10:00', shortLabel: 'UTC+10:00' },
];

const TIMEZONE_STORAGE_KEY = 'auvyq_timezone_v1';

const UTC_OFFSET_RE = /^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i;

export function parseUtcOffsetMinutes(tz?: string | null): number | null {
  if (!tz || typeof tz !== 'string') return null;
  const trimmed = tz.trim();
  if (!trimmed) return null;
  if (trimmed.toUpperCase() === 'UTC' || trimmed.toUpperCase() === 'GMT') {
    return 0;
  }
  const match = trimmed.match(UTC_OFFSET_RE);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number(match[2]);
  const minutes = match[3] ? Number(match[3]) : 0;
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 14 || minutes >= 60) {
    return null;
  }
  const total = sign * (hours * 60 + minutes);
  if (total < -12 * 60 || total > 14 * 60) return null;
  return total;
}

export function formatUtcOffsetFromMinutes(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(Math.round(offsetMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

export function normalizeUtcOffsetId(tz?: string | null): string {
  const parsedOffset = parseUtcOffsetMinutes(tz);
  if (parsedOffset !== null) {
    return formatUtcOffsetFromMinutes(parsedOffset);
  }
  if (tz && isValidIanaTimeZone(tz)) {
    const label = getTimeZoneOffsetLabel(tz.trim());
    if (parseUtcOffsetMinutes(label) !== null) {
      return formatUtcOffsetFromMinutes(parseUtcOffsetMinutes(label)!);
    }
  }
  return DEFAULT_UTC_OFFSET;
}

function isValidIanaTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function isValidTimeZone(tz?: string | null): tz is string {
  if (!tz || typeof tz !== 'string' || !tz.trim()) return false;
  const trimmed = tz.trim();
  if (parseUtcOffsetMinutes(trimmed) !== null) return true;
  return isValidIanaTimeZone(trimmed);
}

let activeTimeZoneState: string = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TIMEZONE_STORAGE_KEY);
      if (isValidTimeZone(saved)) {
        const offsetMins = parseUtcOffsetMinutes(saved);
        return offsetMins !== null ? formatUtcOffsetFromMinutes(offsetMins) : saved.trim();
      }
    }
  } catch {
    // ignore storage errors
  }
  return SRI_LANKA_TIME_ZONE;
})();

export function getActiveTimeZone(): string {
  return activeTimeZoneState;
}

export function subscribeActiveTimeZoneChange(listener: (tz: string) => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  const onCustom = (evt: Event) => {
    const detail = (evt as CustomEvent<string>)?.detail;
    listener(isValidTimeZone(detail) ? detail : getActiveTimeZone());
  };
  const onStorage = (evt: StorageEvent) => {
    if (evt.key === TIMEZONE_STORAGE_KEY && isValidTimeZone(evt.newValue)) {
      const offsetMins = parseUtcOffsetMinutes(evt.newValue);
      activeTimeZoneState = offsetMins !== null ? formatUtcOffsetFromMinutes(offsetMins) : evt.newValue.trim();
      listener(activeTimeZoneState);
    }
  };
  window.addEventListener('auvyq-timezone-change', onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('auvyq-timezone-change', onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function setActiveTimeZone(tz?: string | null): string {
  let next: string = SRI_LANKA_TIME_ZONE;
  if (isValidTimeZone(tz)) {
    const offsetMins = parseUtcOffsetMinutes(tz);
    next = offsetMins !== null ? formatUtcOffsetFromMinutes(offsetMins) : tz.trim();
  }
  const changed = activeTimeZoneState !== next;
  activeTimeZoneState = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TIMEZONE_STORAGE_KEY, next);
    }
    if (
      changed &&
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      const dispatch = () => {
        try {
          window.dispatchEvent(new CustomEvent('auvyq-timezone-change', { detail: next }));
        } catch {
          // ignore dispatch errors
        }
      };
      if (typeof window.setTimeout === 'function') {
        window.setTimeout(dispatch, 0);
      } else {
        dispatch();
      }
    }
  } catch {
    // ignore storage/event errors
  }
  return activeTimeZoneState;
}

const LEGACY_IANA_SHORT_LABELS: Record<string, string> = {
  'Asia/Colombo': 'UTC+5:30',
  'Asia/Kolkata': 'UTC+5:30',
  'Asia/Dubai': 'UAE',
  'Asia/Singapore': 'SGT',
  'Asia/Tokyo': 'JST',
  'Europe/London': 'UK',
  'Europe/Berlin': 'CET',
  'America/New_York': 'NY',
  'America/Los_Angeles': 'LA',
  'Australia/Sydney': 'SYD',
};

export function getTimeZoneShortLabel(tz: string = getActiveTimeZone()): string {
  const offsetMins = parseUtcOffsetMinutes(tz);
  if (offsetMins !== null) {
    return formatUtcOffsetFromMinutes(offsetMins);
  }
  if (LEGACY_IANA_SHORT_LABELS[tz]) {
    return LEGACY_IANA_SHORT_LABELS[tz];
  }
  return getTimeZoneOffsetLabel(tz);
}

export function getTimeZoneOffsetLabel(
  tz: string = getActiveTimeZone(),
  date: Date = new Date()
): string {
  const validTz = isValidTimeZone(tz) ? tz.trim() : SRI_LANKA_TIME_ZONE;
  const fixedOffsetMins = parseUtcOffsetMinutes(validTz);
  if (fixedOffsetMins !== null) {
    return formatUtcOffsetFromMinutes(fixedOffsetMins);
  }
  if (validTz === SRI_LANKA_TIME_ZONE) return SRI_LANKA_OFFSET_LABEL;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: validTz,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const raw = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    if (raw === 'GMT' || raw === 'UTC') return 'UTC+0:00';
    const normalized = raw.replace(/^GMT/i, 'UTC');
    const parsed = parseUtcOffsetMinutes(normalized);
    return parsed !== null ? formatUtcOffsetFromMinutes(parsed) : normalized;
  } catch {
    return DEFAULT_UTC_OFFSET;
  }
}

export function getActiveTimeZoneLabel(date: Date = new Date()): string {
  const tz = getActiveTimeZone();
  return getTimeZoneOffsetLabel(tz, date);
}

function resolveFormatterTarget(
  date: Date,
  tzInput?: string
): { displayDate: Date; intlTimeZone: string; resolvedTz: string } {
  const resolvedTz = isValidTimeZone(tzInput) ? tzInput.trim() : getActiveTimeZone();
  const fixedOffsetMins = parseUtcOffsetMinutes(resolvedTz);
  if (fixedOffsetMins !== null) {
    return {
      displayDate: new Date(date.getTime() + fixedOffsetMins * 60_000),
      intlTimeZone: 'UTC',
      resolvedTz: formatUtcOffsetFromMinutes(fixedOffsetMins),
    };
  }
  return {
    displayDate: date,
    intlTimeZone: resolvedTz,
    resolvedTz,
  };
}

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
  timeZone?: string;
}

export function formatColomboDateTime(
  value?: string | number | Date | null,
  options: ColomboFormatOptions = {}
): string {
  const { includeSeconds = true, includeOffset = false, fallback = '—', timeZone } = options;
  const parsed = parseUtcDate(value);
  if (!parsed) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  }

  const { displayDate, intlTimeZone, resolvedTz } = resolveFormatterTarget(parsed, timeZone);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: true,
  });

  const formatted = formatter
    .format(displayDate)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());

  return includeOffset ? `${formatted} (${getTimeZoneOffsetLabel(resolvedTz, parsed)})` : formatted;
}

export function formatColomboTime(
  value?: string | number | Date | null,
  options: { includeSeconds?: boolean; fallback?: string; timeZone?: string; hour12?: boolean } = {}
): string {
  const { includeSeconds = true, fallback = '—', timeZone, hour12 = true } = options;
  const parsed = parseUtcDate(value);
  if (!parsed) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  }

  const { displayDate, intlTimeZone } = resolveFormatterTarget(parsed, timeZone);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12,
  });

  const result = formatter.format(displayDate);
  return hour12 ? result.replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase()) : result;
}

export function formatChartTimestamp(
  timestampMs: number,
  options: {
    includeDate?: boolean;
    includeYear?: boolean;
    compact?: boolean;
    timeZone?: string;
  } = {}
): string {
  const d = new Date(timestampMs);
  if (!Number.isFinite(d.getTime())) return '—';
  const { includeDate = false, includeYear = false, compact = false, timeZone } = options;
  const { displayDate, intlTimeZone } = resolveFormatterTarget(d, timeZone);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    ...(includeDate ? { month: 'short', day: '2-digit' } : {}),
    ...(includeYear ? { year: '2-digit' } : {}),
    ...(includeDate && includeYear && !compact ? {} : { hour: '2-digit', minute: '2-digit', hour12: !compact }),
  });
  return formatter.format(displayDate).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

export function formatLiveClockDateTime(
  date: Date = new Date(),
  tz: string = getActiveTimeZone()
): {
  dateStr: string;
  shortDateStr: string;
  timeStr: string;
  shortTimeStr: string;
  offsetLabel: string;
  shortLabel: string;
  dateTimeStr: string;
} {
  const { displayDate, intlTimeZone, resolvedTz } = resolveFormatterTarget(date, tz);
  const dateStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(displayDate);
  const shortDateStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    month: 'short',
    day: '2-digit',
  }).format(displayDate);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(displayDate)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
  const shortTimeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: intlTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(displayDate)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
  const offsetLabel = getTimeZoneOffsetLabel(resolvedTz, date);
  const shortLabel = getTimeZoneShortLabel(resolvedTz);
  return {
    dateStr,
    shortDateStr,
    timeStr,
    shortTimeStr,
    offsetLabel,
    shortLabel,
    dateTimeStr: `${dateStr} · ${timeStr}`,
  };
}

export function getDateKeyInTimeZone(
  value: string | number | Date = new Date(),
  tz: string = getActiveTimeZone()
): string {
  const parsed = parseUtcDate(value) ?? new Date();
  const { displayDate, intlTimeZone } = resolveFormatterTarget(parsed, tz);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: intlTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(displayDate);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getColomboDateKey(
  value: string | number | Date = new Date(),
  tz: string = SRI_LANKA_TIME_ZONE
): string {
  return getDateKeyInTimeZone(value, tz);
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
