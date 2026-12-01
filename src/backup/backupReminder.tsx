import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';
import type { Book } from '../db/types';
import { IconButton } from '../components/ui/Button';

const LAST_BACKUP_KEY = 'folio.lastBackup';
const SNOOZE_KEY = 'folio.backupSnooze';
const DAY_MS = 86_400_000;
export const BACKUP_INTERVAL_MS = 30 * DAY_MS;
export const BACKUP_SNOOZE_MS = 7 * DAY_MS;

function readNumber(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeNumber(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Reminders are optional.
  }
}

/** Remember a finished backup (resets the reminder). */
export function markBackupDone(now = Date.now()) {
  writeNumber(LAST_BACKUP_KEY, now);
}

/**
 * A backup is due when the library has held books for 30 days without one
 * (counted from the last backup, or from the oldest book), unless snoozed.
 */
export function backupDue(books: readonly Book[], now = Date.now()): { due: boolean; lastBackup: number | null } {
  const lastBackup = readNumber(LAST_BACKUP_KEY);
  if (books.length === 0) return { due: false, lastBackup };
  const since = lastBackup ?? Math.min(...books.map((b) => b.addedAt));
  const snoozedUntil = readNumber(SNOOZE_KEY) ?? 0;
  return { due: now - since >= BACKUP_INTERVAL_MS && now >= snoozedUntil, lastBackup };
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

/** Gentle hint in the library when the last backup is long ago. */
export function BackupReminder({ books }: { books: readonly Book[] }) {
  const [hidden, setHidden] = useState(false);
  const { due, lastBackup } = backupDue(books);
  if (!due || hidden) return null;

  return (
    <div role="status" className="mx-10 mb-6 flex items-center gap-4 rounded-2xl border border-border bg-surface px-5 py-4 lg:mx-14">
      <ShieldCheck size={24} className="shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">Zeit für eine Sicherung</div>
        <div className="text-sm text-muted">
          {lastBackup ? `Letzte Sicherung am ${dateFormat.format(lastBackup)}.` : 'Deine Bibliothek wurde noch nie gesichert.'} Bücher und Lesedaten liegen nur
          auf diesem Gerät.
        </div>
      </div>
      <Link to="/einstellungen#sicherung" className="inline-flex h-11 shrink-0 items-center rounded-full bg-accent px-5 text-sm font-medium text-accent-contrast hover:opacity-90">
        Jetzt sichern
      </Link>
      <IconButton
        icon={X}
        label="Später erinnern"
        onClick={() => {
          writeNumber(SNOOZE_KEY, Date.now() + BACKUP_SNOOZE_MS);
          setHidden(true);
        }}
      />
    </div>
  );
}
