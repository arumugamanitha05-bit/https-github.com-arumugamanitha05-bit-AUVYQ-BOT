import { Mode } from '../types/trading';

export interface PerformanceSnapshot {
  id: string;
  timestamp: string;
  createdAtIso: string;
  mode: Mode;
  symbol: string;
  price: number;
  change24h: number;
  totalEquity: number;
  activeBotsCount: number;
  totalPnL: number;
  winRate: number;
  tradesCount: number;
  summaryNote?: string;
}

const SNAPSHOTS_STORAGE_KEY = 'auvyq_performance_snapshots_v1';
const MAX_SNAPSHOTS_LIMIT = 50;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadPerformanceSnapshots(): PerformanceSnapshot[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PerformanceSnapshot =>
        Boolean(item && typeof item.id === 'string' && typeof item.timestamp === 'string')
    );
  } catch {
    return [];
  }
}

export function savePerformanceSnapshots(snapshots: PerformanceSnapshot[]): {
  ok: boolean;
  error?: string;
} {
  if (!hasLocalStorage()) return { ok: true };
  try {
    const trimmed = snapshots.slice(0, MAX_SNAPSHOTS_LIMIT);
    window.localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(trimmed));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'LocalStorage quota reached. Unable to save snapshot.',
    };
  }
}

export function capturePerformanceSnapshot(
  existing: PerformanceSnapshot[],
  input: {
    mode: Mode;
    symbol: string;
    price: number;
    change24h: number;
    totalEquity: number;
    activeBotsCount: number;
    totalPnL: number;
    winRate: number;
    tradesCount: number;
    summaryNote?: string;
  }
): { ok: boolean; snapshots: PerformanceSnapshot[]; snapshot?: PerformanceSnapshot; error?: string } {
  const now = new Date();
  const newSnapshot: PerformanceSnapshot = {
    id: `snap_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    createdAtIso: now.toISOString(),
    ...input,
  };

  const next = [newSnapshot, ...existing];
  const saved = savePerformanceSnapshots(next);
  if (!saved.ok) {
    return { ok: false, snapshots: existing, error: saved.error };
  }
  return { ok: true, snapshots: next.slice(0, MAX_SNAPSHOTS_LIMIT), snapshot: newSnapshot };
}

export function deletePerformanceSnapshot(
  existing: PerformanceSnapshot[],
  id: string
): PerformanceSnapshot[] {
  const next = existing.filter((s) => s.id !== id);
  savePerformanceSnapshots(next);
  return next;
}
