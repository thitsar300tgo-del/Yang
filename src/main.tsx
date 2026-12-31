import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {installGlobalErrorCapture} from './utils/errorCapture.ts';
import './index.css';

installGlobalErrorCapture();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

function isEmbeddedOrPreviewContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.includes('ais-dev') ||
    host.includes('ais-pre') ||
    host.includes('scf.usercontent') ||
    host.includes('aistudio')
  );
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV || isEmbeddedOrPreviewContext()) {
    // Never allow stale dev/preview service workers to intercept or blank embedded previews
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if ('caches' in window) {
      void caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.includes('workbox') || k.includes('precache') || k.includes('vite-pwa'))
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => {});
    }
  } else {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });

    const updateSW = registerSW({
      immediate: false,
      onNeedRefresh() {
        void updateSW(true);
      },
    });
  }
}

