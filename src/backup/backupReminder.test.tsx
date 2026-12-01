import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { makeBook } from '../test/fixtures';
import { BACKUP_INTERVAL_MS, BackupReminder, backupDue, markBackupDone } from './backupReminder';

const DAY = 86_400_000;
const now = Date.now();

beforeEach(() => localStorage.clear());

describe('backup reminder', () => {
  it('is due 30 days after the oldest book when never backed up', () => {
    expect(backupDue([], now).due).toBe(false);
    expect(backupDue([makeBook({ addedAt: now - 10 * DAY })], now).due).toBe(false);
    expect(backupDue([makeBook({ addedAt: now - 31 * DAY })], now).due).toBe(true);
  });

  it('a backup resets it', () => {
    const books = [makeBook({ addedAt: now - 300 * DAY })];
    markBackupDone(now - 5 * DAY);
    expect(backupDue(books, now)).toEqual({ due: false, lastBackup: now - 5 * DAY });
    expect(backupDue(books, now - 5 * DAY + BACKUP_INTERVAL_MS).due).toBe(true);
  });

  it('links to the backup and can be snoozed for a week', async () => {
    const user = userEvent.setup();
    const books = [makeBook({ addedAt: now - 60 * DAY })];
    const { unmount } = render(
      <MemoryRouter>
        <BackupReminder books={books} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Zeit für eine Sicherung')).toBeInTheDocument();
    expect(screen.getByText(/noch nie gesichert/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jetzt sichern' })).toHaveAttribute('href', '/einstellungen#sicherung');
    await user.click(screen.getByRole('button', { name: 'Später erinnern' }));
    expect(screen.queryByText('Zeit für eine Sicherung')).not.toBeInTheDocument();
    unmount();
    expect(backupDue(books, now + DAY).due).toBe(false);
    expect(backupDue(books, now + 8 * DAY).due).toBe(true);
  });
});
