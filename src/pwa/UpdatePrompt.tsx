import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CheckCircle2 } from 'lucide-react';

const OFFLINE_NOTICE_MS = 6000;

/**
 * Registers the service worker, confirms once when the app is available
 * offline and offers a reload when a new version is available.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(() => setOfflineReady(false), OFFLINE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  if (needRefresh) {
    return (
      <div
        role="status"
        className="fixed right-8 bottom-8 z-50 flex items-center gap-4 rounded-2xl border border-border bg-surface px-5 py-4 shadow-soft"
      >
        <span className="text-sm">Eine neue Version ist verfügbar.</span>
        <button type="button" onClick={() => setNeedRefresh(false)} className="rounded-full px-4 py-2 text-sm text-muted hover:text-text">
          Später
        </button>
        <button
          type="button"
          onClick={() => void updateServiceWorker(true)}
          className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-contrast"
        >
          Aktualisieren
        </button>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div role="status" className="fixed right-8 bottom-8 z-50 flex items-center gap-3 rounded-2xl border border-border bg-surface px-5 py-4 shadow-soft">
        <CheckCircle2 size={18} className="text-chart" aria-hidden="true" />
        <span className="text-sm">Die App ist jetzt auch offline verfügbar.</span>
      </div>
    );
  }

  return null;
}
