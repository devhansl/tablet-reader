import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Upload } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { formatBytes, formatDate } from '../library/format';
import { backupFileName, checkSpace, createBackup, restoreBackup, type RestoreMode, type RestoreResult } from '../backup/backupService';
import { BACKUP_EXTENSION, BackupError, LEGACY_BACKUP_EXTENSION, readBackup, type ParsedBackup } from '../backup/format';
import { THEME_STORAGE_KEY, isThemeId } from '../theme/themes';
import { useTheme } from '../theme/ThemeContext';
import { SettingsCard } from './SettingsCard';
import { markBackupDone } from '../backup/backupReminder';

type Status =
  | { kind: 'idle' }
  | { kind: 'working'; label: string; done: number; total: number }
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string };

function errorMessage(error: unknown): string {
  if (error instanceof BackupError) return error.message;
  if (error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)) return 'Nicht genügend Speicherplatz.';
  return 'Der Vorgang ist fehlgeschlagen.';
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before releasing the URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function BackupSection() {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const fileInput = useRef<HTMLInputElement>(null);
  const { setTheme } = useTheme();
  const busy = status.kind === 'working';

  // Reloading or closing the app mid-restore would leave a partial library.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  const exportLibrary = async () => {
    setStatus({ kind: 'working', label: 'Sicherung wird erstellt', done: 0, total: 0 });
    try {
      const { blob, books } = await createBackup((done, total) => setStatus({ kind: 'working', label: 'Sicherung wird erstellt', done, total }));
      download(blob, backupFileName());
      markBackupDone();
      setStatus({ kind: 'success', message: `Sicherung mit ${books} ${books === 1 ? 'Buch' : 'Büchern'} (${formatBytes(blob.size)}) erstellt.` });
    } catch (error) {
      setStatus({ kind: 'error', message: errorMessage(error) });
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setStatus({ kind: 'idle' });
    try {
      setPending(await readBackup(file));
      setMode('merge');
    } catch (error) {
      setStatus({ kind: 'error', message: errorMessage(error) });
    }
  };

  const restore = async () => {
    const backup = pending;
    if (!backup) return;
    setPending(null);
    setStatus({ kind: 'working', label: 'Sicherung wird wiederhergestellt', done: 0, total: backup.manifest.books.length });
    try {
      await checkSpace(backup);
      const result: RestoreResult = await restoreBackup(backup, mode, (done, total) =>
        setStatus({ kind: 'working', label: 'Sicherung wird wiederhergestellt', done, total }),
      );
      if (mode === 'replace') {
        const theme = localStorage.getItem(THEME_STORAGE_KEY);
        if (isThemeId(theme)) setTheme(theme);
      }
      const skipped = result.booksSkipped > 0 ? `, ${result.booksSkipped} bereits vorhanden` : '';
      setStatus({
        kind: 'success',
        message: `${result.booksAdded} ${result.booksAdded === 1 ? 'Buch' : 'Bücher'} wiederhergestellt${skipped}, ${result.bookmarks} Lesezeichen, ${result.collections} Sammlungen.`,
      });
    } catch (error) {
      setStatus({ kind: 'error', message: errorMessage(error) });
    }
  };

  const m = pending?.manifest;

  return (
    <SettingsCard title="Datensicherung">
      <p className="text-sm leading-relaxed text-muted">
        Die Sicherung enthält alle Bücher mit PDF-Dateien, Covern, Lesefortschritt, Lesezeichen, Notizen, Sammlungen, Statistik und Einstellungen.
        Sie wird als Datei auf diesem Gerät gespeichert – ohne Cloud.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button variant="primary" icon={Download} onClick={() => void exportLibrary()} disabled={busy}>
          Sicherung erstellen
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={`${BACKUP_EXTENSION},${LEGACY_BACKUP_EXTENSION},application/octet-stream`}
          className="hidden"
          data-testid="backup-input"
          onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button icon={Upload} onClick={() => fileInput.current?.click()} disabled={busy}>
          Sicherung wiederherstellen
        </Button>
      </div>

      {status.kind !== 'idle' && (
        <div role="status" className="mt-5 flex items-start gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm">
          {status.kind === 'working' && <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin" aria-hidden="true" />}
          {status.kind === 'success' && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-chart" aria-hidden="true" />}
          {status.kind === 'error' && <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-500" aria-hidden="true" />}
          <span>
            {status.kind === 'working'
              ? `${status.label}${status.total > 0 ? ` … ${Math.min(status.done + 1, status.total)} von ${status.total}` : ' …'}`
              : status.message}
          </span>
        </div>
      )}

      {pending && m && (
        <Modal
          title="Sicherung wiederherstellen"
          onClose={() => setPending(null)}
          width="max-w-xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setPending(null)}>
                Abbrechen
              </Button>
              <Button variant={mode === 'replace' ? 'danger' : 'primary'} onClick={() => void restore()}>
                Wiederherstellen
              </Button>
            </>
          }
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Erstellt am</dt>
            <dd>{formatDate(m.createdAt)}</dd>
            <dt className="text-muted">Inhalt</dt>
            <dd>
              {m.books.length} {m.books.length === 1 ? 'Buch' : 'Bücher'}, {m.bookmarks.length} Lesezeichen, {m.collections.length} Sammlungen
            </dd>
            <dt className="text-muted">Größe</dt>
            <dd>{formatBytes(pending.size)}</dd>
          </dl>

          <fieldset className="mt-6 space-y-3">
            <legend className="mb-2 font-medium">Wie soll wiederhergestellt werden?</legend>
            {(
              [
                ['merge', 'Zusammenführen', 'Fehlende Bücher, Lesezeichen und Sammlungen ergänzen. Vorhandenes bleibt unverändert.'],
                ['replace', 'Bibliothek ersetzen', 'Die aktuelle Bibliothek wird vollständig gelöscht und durch die Sicherung ersetzt, inklusive Einstellungen.'],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${mode === value ? 'border-accent' : 'border-border hover:border-muted'}`}
              >
                <input type="radio" name="restore-mode" className="mt-1 accent-[var(--c-accent)]" checked={mode === value} onChange={() => setMode(value)} />
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-sm text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </Modal>
      )}
    </SettingsCard>
  );
}
