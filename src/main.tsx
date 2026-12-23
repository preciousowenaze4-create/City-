import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

import { registerSW } from 'virtual:pwa-register';

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: false,
      onRegisterError() {
        // Ignore SW registration failures in restricted embedded previews
      },
    });
  } catch {
    // Ignore environments where serviceWorker throws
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

