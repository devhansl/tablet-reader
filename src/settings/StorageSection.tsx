import { useCallback, useEffect, useState } from 'react';
import { HardDrive, ShieldCheck, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Button } from '../components/ui/Button';
import { formatBytes } from '../library/format';
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from '../storage/storage';
import { SettingsCard } from './SettingsCard';

function useServiceWorkerReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(() =>
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? !!navigator.serviceWorker.controller : null,
  );
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let active = true;
    void navigator.serviceWorker.ready.then(() => active && setReady(true));
    return () => {
      active = false;
    };
  }, []);
  return ready;
}

export function OfflineSection() {
  const ready = useServiceWorkerReady();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return (
    <SettingsCard title="Offline">
      <div className="flex items-start gap-4">
        {online ? <Wifi className="mt-0.5 shrink-0 text-muted" size={22} aria-hidden="true" /> : <WifiOff className="mt-0.5 shrink-0 text-muted" size={22} aria-hidden="true" />}
        <div>
          <div className="font-medium">
            {ready === null ? 'Offline-Betrieb nicht verfügbar' : ready ? 'Die App ist vollständig offline nutzbar' : 'Offline-Betrieb wird eingerichtet …'}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {ready === null
              ? 'Dieser Browser oder diese Verbindung (kein HTTPS) unterstützt keinen Service Worker.'
              : `App und PDF-Darstellung sind auf dem Gerät gespeichert. Bücher werden nie übertragen. Aktuell ${online ? 'online' : 'offline'}.`}
          </p>
        </div>
      </div>
    </SettingsCard>
  );
}

export function StorageSection() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [requested, setRequested] = useState(false);
  const bookCount = useLiveQuery(() => db.books.count(), []);
  const libraryBytes = useLiveQuery(async () => (await db.books.toArray()).reduce((sum, b) => sum + b.fileSize, 0), []);

  const refresh = useCallback(() => void getStorageInfo().then(setInfo), []);
  useEffect(refresh, [refresh, bookCount]);

  const request = async () => {
    await requestPersistentStorage();
    setRequested(true);
    refresh();
  };

  const usedRatio = info?.usage != null && info.quota ? Math.min(1, info.usage / info.quota) : null;

  return (
    <SettingsCard title="Speicher">
      <div className="flex items-start gap-4">
        <HardDrive className="mt-0.5 shrink-0 text-muted" size={22} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {bookCount ?? 0} {bookCount === 1 ? 'Buch' : 'Bücher'} · {formatBytes(libraryBytes ?? 0)} PDF-Daten
          </div>
          {usedRatio !== null && info?.usage != null && info.quota != null && (
            <>
              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
                role="meter"
                aria-label="Belegter Speicher"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(usedRatio * 100)}
              >
                <div className="h-full rounded-full bg-chart" style={{ width: `${Math.max(usedRatio * 100, 1)}%` }} />
              </div>
              <div className="mt-1.5 text-sm text-muted">
                {formatBytes(info.usage)} von {formatBytes(info.quota)} verfügbarem Browser-Speicher belegt
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 flex items-start gap-4 border-t border-border pt-5">
        {info?.persisted ? (
          <ShieldCheck className="mt-0.5 shrink-0 text-chart" size={22} aria-hidden="true" />
        ) : (
          <ShieldAlert className="mt-0.5 shrink-0 text-muted" size={22} aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-medium">{info?.persisted ? 'Dauerhafter Speicher aktiv' : 'Speicher nicht dauerhaft geschützt'}</div>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {info?.persisted
              ? 'Der Browser löscht deine Bücher nicht automatisch, auch nicht bei knappem Speicherplatz.'
              : 'Bei knappem Speicher darf der Browser Daten entfernen. Installiere die App auf dem Startbildschirm, damit der Schutz gewährt wird, und erstelle regelmäßig eine Sicherung.'}
          </p>
          {info && !info.persisted && info.supported && (
            <div className="mt-3 flex items-center gap-3">
              <Button onClick={() => void request()}>Dauerhaften Speicher anfordern</Button>
              {requested && <span className="text-sm text-muted">Vom Browser abgelehnt – siehe Hinweis oben.</span>}
            </div>
          )}
        </div>
      </div>
    </SettingsCard>
  );
}
