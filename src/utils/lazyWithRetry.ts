import React, { ComponentType, lazy } from 'react';

const RELOAD_COOLDOWN_KEY = 'auvyq_chunk_recover_ts';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\d]+ failed|Loading CSS chunk|Unable to preload CSS/i.test(
    message
  );
}

export function isReactInstanceMismatchError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  return /Invalid hook call|Cannot read properties of null \(reading '(?:useState|useEffect|useMemo|useCallback|useRef|useContext|useReducer|useLayoutEffect|useId|useSyncExternalStore)'\)/i.test(
    message
  );
}

export async function clearCachesAndReloadGuarded(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const prevTs = Number(window.sessionStorage.getItem(RELOAD_COOLDOWN_KEY) || '0');
    if (Number.isFinite(prevTs) && Date.now() - prevTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // Ignore sessionStorage restriction
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // Ignore cache cleanup errors and proceed to reload
  }

  window.location.reload();
  return true;
}

/**
 * Wraps React.lazy with exponential-backoff retries for transient dev-server / network hiccups,
 * and a guarded one-time cache-clear reload if a module hash or dev server restarted.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  moduleName?: string
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const retryDelaysMs = [350, 900, 1600];
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err) || attempt >= retryDelaysMs.length) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
    }

    if (isDynamicImportError(lastError)) {
      const reloaded = await clearCachesAndReloadGuarded();
      if (reloaded) {
        // Keep Suspense pending while browser reloads to avoid flashing ErrorBoundary
        return new Promise<{ default: T }>(() => {});
      }
    }

    if (moduleName && lastError instanceof Error) {
      lastError.message = `${lastError.message} (${moduleName})`;
    }
    throw lastError;
  });
}
