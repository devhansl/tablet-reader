import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db } from '../db/db';
import { makeBook } from '../test/fixtures';
import { writeBackup } from '../backup/format';
import { ThemeProvider } from '../theme/ThemeProvider';
import { SettingsPage } from './SettingsPage';

function renderSettings() {
  render(
    <ThemeProvider>
      <SettingsPage />
    </ThemeProvider>,
  );
}

function backupFile() {
  const blob = writeBackup({
    createdAt: Date.now(),
    books: [{ book: makeBook({ id: 'x', title: 'Aus Sicherung', hash: 'hx' }), file: new Blob(['%PDF']), cover: null }],
    collections: [],
    bookmarks: [{ id: 'bm', bookId: 'x', page: 2, title: 'Seite 2', note: '', createdAt: 1, updatedAt: 1 }],
    readingDays: [],
    settings: { 'folio.theme': 'oled' },
  });
  return new File([blob], 'folio-sicherung.folio');
}

describe('SettingsPage – backup', () => {
  it('previews a backup and restores it, replacing the library and theme', async () => {
    const user = userEvent.setup();
    await db.books.add(makeBook({ id: 'old', hash: 'old' }));
    renderSettings();

    fireEvent.change(screen.getByTestId('backup-input'), { target: { files: [backupFile()] } });
    const dialog = await screen.findByRole('dialog', { name: 'Sicherung wiederherstellen' });
    expect(within(dialog).getByText('1 Buch, 1 Lesezeichen, 0 Sammlungen')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Zusammenführen/ })).toBeChecked();

    await user.click(within(dialog).getByRole('radio', { name: /Bibliothek ersetzen/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Wiederherstellen' }));

    expect(await screen.findByText('1 Buch wiederhergestellt, 1 Lesezeichen, 0 Sammlungen.')).toBeInTheDocument();
    expect((await db.books.toArray()).map((b) => b.id)).toEqual(['x']);
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('oled'));
  });

  it('reports invalid files', async () => {
    renderSettings();
    fireEvent.change(screen.getByTestId('backup-input'), { target: { files: [new File(['kein backup, nur text'], 'x.folio')] } });
    expect(await screen.findByText('Die Datei ist keine Read-Me-Hard-Sicherung.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows offline and storage sections', async () => {
    renderSettings();
    expect(screen.getByRole('heading', { name: 'Datensicherung' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Speicher' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Offline' })).toBeInTheDocument();
  });
});
