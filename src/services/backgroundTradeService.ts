import { BotModel, CryptoTicker, Order, UserProfile } from '../types/trading';

const LAST_TICK_STORAGE_KEY = 'auvyq_last_bg_tick_v1';

export function getLastBackgroundTickTime(): number {
  try {
    const raw = window.localStorage.getItem(LAST_TICK_STORAGE_KEY);
    if (!raw) return Date.now();
    const parsed = Number(raw);
    return isNaN(parsed) ? Date.now() : parsed;
  } catch {
    return Date.now();
  }
}

export function saveLastBackgroundTickTime(timeMs: number): void {
  try {
    window.localStorage.setItem(LAST_TICK_STORAGE_KEY, String(timeMs));
  } catch {
    // Non-fatal
  }
}

export function calculateMissedTickCycles(lastTickTimeMs: number, intervalMs = 5000): number {
  const elapsed = Date.now() - lastTickTimeMs;
  if (elapsed <= intervalMs) return 0;
  const missed = Math.floor(elapsed / intervalMs);
  return Math.min(15, Math.max(0, missed)); // Cap catch-up ticks to 15 to prevent lag
}
