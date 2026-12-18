import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Silently unregister any stale service workers and clear caches in the browser
// to prevent reload loops and white screens without calling window.location.reload()
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister().catch(() => {});
      }
    }).catch(() => {});
  } catch {
    // Ignore environments where serviceWorker throws
  }
}

if (typeof caches !== 'undefined') {
  try {
    caches.keys().then((keys) => {
      for (const k of keys) {
        if (k.includes('workbox') || k.includes('local-world') || k.includes('sw-')) {
          caches.delete(k).catch(() => {});
        }
      }
    }).catch(() => {});
  } catch {
    // Ignore restricted caches
  }
}

if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  void navigator.storage.persist().catch(() => {});
}

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason ?? '');
    if (
      /AbortError|NetworkError|Failed to fetch|Load failed|decodeAudioData|WebGL/i.test(msg)
    ) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

