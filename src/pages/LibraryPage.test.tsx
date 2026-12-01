import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { db } from '../db/db';
import { makeBook } from '../test/fixtures';
import { LibraryPage } from './LibraryPage';

async function seed() {
  await db.books.bulkAdd([
    makeBook({ id: 'a', title: 'Alpha', author: 'Ada', lastOpenedAt: 5, progress: 0.4, currentPage: 40 }),
    makeBook({ id: 'b', title: 'Beta', author: 'Bob', lastOpenedAt: null }),
    makeBook({ id: 'c', title: 'Gamma', author: 'Cleo', lastOpenedAt: 9, progress: 1 }),
  ]);
}

function renderPage() {
  return render(
    <MemoryRouter>
      <LibraryPage />
    </MemoryRouter>,
  );
}

const bookLinks = () => screen.queryAllByRole('link', { name: /öffnen$/ }).map((l) => l.getAttribute('aria-label'));

describe('LibraryPage', () => {
  it('shows an empty state with a working import button', async () => {
    renderPage();
    expect(await screen.findByText('Noch keine Bücher')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PDF importieren' })).toBeEnabled();
  });

  it('lists stored books with reader links', async () => {
    await seed();
    renderPage();
    await waitFor(() => expect(bookLinks()).toHaveLength(3));
    expect(screen.getByRole('link', { name: 'Alpha öffnen' })).toHaveAttribute('href', '/lesen/a');
    expect(screen.getByText('3 Bücher')).toBeInTheDocument();
  });

  it('searches, filters and switches view', async () => {
    const user = userEvent.setup();
    await seed();
    renderPage();
    await waitFor(() => expect(bookLinks()).toHaveLength(3));

    await user.type(screen.getByRole('searchbox'), 'bob');
    expect(bookLinks()).toEqual(['Beta öffnen']);
    await user.click(screen.getByRole('button', { name: 'Suche leeren' }));

    await user.click(screen.getByRole('radio', { name: 'Gelesen' }));
    expect(bookLinks()).toEqual(['Gamma öffnen']);
    await user.click(screen.getByRole('radio', { name: 'Ungelesen' }));
    expect(bookLinks()).toEqual(['Beta öffnen']);
    await user.click(screen.getByRole('radio', { name: 'Alle' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sortieren nach' }), 'title');
    await user.click(screen.getByRole('button', { name: 'Absteigend sortiert' }));
    expect(bookLinks()).toEqual(['Alpha öffnen', 'Beta öffnen', 'Gamma öffnen']);

    await user.click(screen.getByRole('radio', { name: 'Listenansicht' }));
    expect(screen.getByText('40 % · S. 40 von 100')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('liesl.library')!)).toMatchObject({ view: 'list', sort: 'title', direction: 'asc' });
  });

  it('marks favorites, assigns collections and filters by shelf', async () => {
    const user = userEvent.setup();
    await seed();
    renderPage();

    // Favorite + new collection from the edit dialog.
    await user.click(await screen.findByRole('button', { name: 'Beta bearbeiten' }));
    let dialog = screen.getByRole('dialog', { name: 'Buch bearbeiten' });
    await user.click(within(dialog).getByRole('button', { name: 'Favorit' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Favorit' })).toHaveAttribute('aria-pressed', 'true'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Neue Sammlung für dieses Buch' }), 'Klassiker{Enter}');
    await waitFor(() => expect(within(dialog).getByRole('checkbox', { name: 'Klassiker' })).toBeChecked());
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));

    // Assign a second book to the existing collection.
    await user.click(screen.getByRole('button', { name: 'Gamma bearbeiten' }));
    dialog = screen.getByRole('dialog', { name: 'Buch bearbeiten' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Klassiker' }));
    await waitFor(() => expect(within(dialog).getByRole('checkbox', { name: 'Klassiker' })).toBeChecked());
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));

    const shelves = screen.getByRole('radiogroup', { name: 'Regal' });
    await user.click(within(shelves).getByRole('radio', { name: /Favoriten/ }));
    expect(bookLinks()).toEqual(['Beta öffnen']);
    await user.click(within(shelves).getByRole('radio', { name: /Klassiker/ }));
    expect(bookLinks().sort()).toEqual(['Beta öffnen', 'Gamma öffnen']);
    expect(within(shelves).getByRole('radio', { name: /Klassiker/ })).toHaveTextContent('2');
  });

  it('manages collections: rename and delete keeps the books', async () => {
    const user = userEvent.setup();
    await seed();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Sammlungen verwalten' }));
    const dialog = screen.getByRole('dialog', { name: 'Sammlungen' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Name der neuen Sammlung' }), 'Uni');
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Uni umbenennen' }));
    await user.clear(within(dialog).getByRole('textbox', { name: 'Neuer Name' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Neuer Name' }), 'Studium{Enter}');
    await waitFor(async () => expect((await db.collections.toArray())[0]?.name).toBe('Studium'));

    await user.click(within(dialog).getByRole('button', { name: 'Studium löschen' }));
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(async () => expect(await db.collections.count()).toBe(0));
    expect(await db.books.count()).toBe(3);
  });

  it('shows the last unfinished book as "Weiterlesen" on top, hidden while searching', async () => {
    const user = userEvent.setup();
    await seed();
    renderPage();
    const card = await screen.findByRole('region', { name: 'Weiterlesen' });
    // Gamma was read later but is finished; Alpha is the book in progress.
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/lesen/a');
    expect(card).toHaveTextContent('Seite 40 von 100 · 40 %');
    await user.type(screen.getByRole('searchbox'), 'beta');
    expect(screen.queryByRole('region', { name: 'Weiterlesen' })).not.toBeInTheDocument();
  });

  it('edits metadata and deletes a book', async () => {
    const user = userEvent.setup();
    await seed();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Alpha bearbeiten' }));

    const dialog = screen.getByRole('dialog', { name: 'Buch bearbeiten' });
    const titleInput = within(dialog).getByRole('textbox', { name: 'Titel' });
    await user.clear(titleInput);
    await user.type(titleInput, 'Alpha 2');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((await db.books.get('a'))?.title).toBe('Alpha 2');

    await user.click(await screen.findByRole('button', { name: 'Alpha 2 bearbeiten' }));
    await user.click(screen.getByRole('button', { name: 'Buch löschen' }));
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(bookLinks()).toHaveLength(2));
    expect(await db.books.get('a')).toBeUndefined();
  });
});
