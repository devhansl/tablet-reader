import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { db } from '../db/db';
import { makeBook } from '../test/fixtures';
import { dayKey } from '../stats/stats';
import { BookmarksPage } from './BookmarksPage';
import { StatsPage } from './StatsPage';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 });
});

function renderAt(element: React.ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/', element },
      { path: '/lesen/:bookId', element: <div>Reader</div> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('BookmarksPage', () => {
  async function seed() {
    await db.books.bulkAdd([makeBook({ id: 'a', title: 'Alpha' }), makeBook({ id: 'z', title: 'Zeta' })]);
    const now = Date.now();
    await db.bookmarks.bulkAdd([
      { id: '1', bookId: 'z', page: 40, title: 'Schluss', note: '', createdAt: now, updatedAt: now },
      { id: '2', bookId: 'a', page: 12, title: 'Kapitel 2', note: 'Zitat für Referat', createdAt: now, updatedAt: now },
      { id: '3', bookId: 'a', page: 3, title: 'Vorwort', note: '', createdAt: now, updatedAt: now },
      { id: '4', bookId: 'deleted-book', page: 1, title: 'Verwaist', note: '', createdAt: now, updatedAt: now },
    ]);
  }

  it('groups bookmarks by book, sorted by page, ignoring deleted books', async () => {
    await seed();
    renderAt(<BookmarksPage />);
    const alpha = await screen.findByRole('region', { name: 'Alpha' });
    expect(within(alpha).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Vorwort'),
      expect.stringContaining('Kapitel 2'),
    ]);
    expect(screen.getByRole('region', { name: 'Zeta' })).toBeInTheDocument();
    expect(screen.queryByText('Verwaist')).not.toBeInTheDocument();
    expect(screen.getByText('3 Lesezeichen')).toBeInTheDocument();
  });

  it('searches notes, filters to bookmarks with notes and opens the page', async () => {
    const user = userEvent.setup();
    await seed();
    const router = renderAt(<BookmarksPage />);
    await screen.findByRole('region', { name: 'Alpha' });

    await user.type(screen.getByRole('searchbox'), 'referat');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await user.clear(screen.getByRole('searchbox'));

    await user.click(screen.getByRole('radio', { name: 'Mit Notiz' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Zeta' })).not.toBeInTheDocument();

    await user.click(screen.getByText('Kapitel 2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/lesen/a'));
    expect(router.state.location.search).toBe('?seite=12');
  });

  it('"Weiterlesen" opens the book at the bookmarked page', async () => {
    const user = userEvent.setup();
    await seed();
    const router = renderAt(<BookmarksPage />);
    await user.click(await screen.findByRole('button', { name: 'Schluss weiterlesen' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/lesen/z'));
    expect(router.state.location.search).toBe('?seite=40');
  });

  it('shows an empty state', async () => {
    renderAt(<BookmarksPage />);
    expect(await screen.findByText('Keine Lesezeichen')).toBeInTheDocument();
  });
});

describe('StatsPage', () => {
  it('shows an empty state without reading data', async () => {
    renderAt(<StatsPage />);
    expect(await screen.findByText('Noch keine Lesedaten')).toBeInTheDocument();
  });

  it('shows totals, a daily chart with table view and recently read books', async () => {
    localStorage.removeItem('liesl.stats');
    const user = userEvent.setup();
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - 86_400_000);
    await db.books.bulkAdd([
      makeBook({ id: 'r', title: 'Roman', pageCount: 100, progress: 0.4, currentPage: 40, lastOpenedAt: 2, readingTimeMs: 40 * 60_000 }),
      makeBook({ id: 'f', title: 'Fertig', progress: 1, lastOpenedAt: 1 }),
    ]);
    await db.readingDays.bulkAdd([
      { bookId: 'r', day: today, ms: 30 * 60_000, pages: 30 },
      { bookId: 'r', day: yesterday, ms: 10 * 60_000, pages: 10 },
    ]);
    renderAt(<StatsPage />);

    expect(await screen.findByText('Lesezeit gesamt')).toBeInTheDocument();
    expect(screen.getAllByText('0,67 Stunden').length).toBeGreaterThan(0);
    expect(screen.getByText('2 Tage')).toBeInTheDocument();
    // The chart appears once its container has been measured.
    expect(await screen.findByRole('img', { name: /Lesezeit pro Tag/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tabelle' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(31);
    expect(rows[1]).toHaveTextContent('30 Min.');

    const recent = screen.getByRole('link', { name: /Roman/ });
    expect(recent).toHaveAttribute('href', '/lesen/r');
    // 60 pages left at 1 minute per page.
    expect(recent).toHaveTextContent('60 Seiten · ca. 1 Stunde');

    // Selectable time unit, remembered.
    await user.click(screen.getByRole('radio', { name: 'Minuten' }));
    expect(screen.getAllByText('40 Minuten').length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem('liesl.stats')!)).toMatchObject({ unit: 'min' });
    await user.click(screen.getByRole('radio', { name: 'Tage' }));
    expect(screen.getAllByText('0,03 Tage').length).toBeGreaterThan(0);

    // Daily goal: default 20 min, 30 min read today, reached today, not yesterday (only 10 min).
    const goal = screen.getByRole('region', { name: 'Tagesziel' });
    expect(goal).toHaveTextContent('Tagesziel erreicht');
    expect(goal).toHaveTextContent('30 Min. von 20 Min.');
    expect(goal).toHaveTextContent('Ziel an 1 Tag in Folge erreicht');
    await user.click(screen.getByRole('button', { name: 'Tagesziel erhöhen' }));
    await user.click(screen.getByRole('button', { name: 'Tagesziel erhöhen' }));
    expect(goal).toHaveTextContent('30 Min. von 30 Min.');
    await user.click(screen.getByRole('button', { name: 'Tagesziel erhöhen' }));
    expect(goal).not.toHaveTextContent('Tagesziel erreicht');
    await user.click(screen.getByRole('button', { name: 'Diagramm' }));
    expect(await screen.findByTestId('goal-line')).toHaveTextContent('Ziel 35 Min.');
    // Drawn after (above) the bars, not hidden behind them.
    const line = screen.getByTestId('goal-line');
    const bars = [...line.closest('svg')!.querySelectorAll('path[fill="var(--c-chart)"]')];
    expect(bars.length).toBeGreaterThan(0);
    expect(bars.every((bar) => bar.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});
