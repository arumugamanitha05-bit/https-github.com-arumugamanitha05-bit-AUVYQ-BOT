import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

async function clearAppCachesAndReloadOnce(flagKey: string) {
  try {
    if (sessionStorage.getItem(flagKey) === '1') return;
    sessionStorage.setItem(flagKey, '1');
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore storage/cache errors in restricted webviews
  }
  window.location.reload();
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    void clearAppCachesAndReloadOnce('auvyq_preload_recovered');
  });

  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let lastUpdateCheck = 0;

      if (hadController) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          try {
            const prevReloadTs = Number(sessionStorage.getItem('auvyq_sw_reload_ts') || '0');
            if (Date.now() - prevReloadTs < 5000) return;
            sessionStorage.setItem('auvyq_sw_reload_ts', String(Date.now()));
          } catch {
            // ignore
          }
          window.location.reload();
        });
      }

      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          const triggerUpdate = (force = false) => {
            const now = Date.now();
            if (!force && now - lastUpdateCheck < 10000) return;
            lastUpdateCheck = now;
            registration.update().catch(() => {});
          };
          triggerUpdate(true);
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') triggerUpdate(false);
          });
        },
        onRegisterError() {
          // Ignore service worker registration errors in restricted webviews/iframes
        },
      });
    } else {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => {
          void reg.unregister().catch(() => {});
        });
      }).catch(() => {});
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="AUVYQ Application Recovery">
    <App />
  </ErrorBoundary>
);
