import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { db } from '../db/db';
import { makeBook } from '../test/fixtures';
import { ReaderPage } from './ReaderPage';

const PAGE_COUNT = 10;

// pdf.js cannot run in jsdom: provide a minimal document stand-in.
vi.mock('../pdf/pdfjs', () => {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 850 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
  };
  return {
    openPdfBlob: async () => ({
      numPages: PAGE_COUNT,
      getPage: async (n: number) => ({
        ...page,
        getTextContent: async () => ({ items: [{ str: n === 7 ? 'Hier liegt der Schatz.' : `Gewoehnlicher Text ${n}`, hasEOL: false }] }),
      }),
      getOutline: async () => [
        { title: 'Kapitel Eins', dest: [0], items: [] },
        { title: 'Kapitel Zwei', dest: [5], items: [] },
      ],
    }),
    closePdf: async () => {},
  };
});

// page-flip needs real layout; a stand-in records navigation and emits 'flip'.
const flipMock = vi.hoisted(() => ({ instances: [] as Array<{ index: number; calls: string[] }> }));
vi.mock('page-flip', () => ({
  PageFlip: class {
    index: number;
    calls: string[] = [];
    handlers = new Map<string, (e: { data: unknown }) => void>();
    constructor(
      private el: HTMLElement,
      settings: { startPage: number },
    ) {
      this.index = settings.startPage;
      flipMock.instances.push(this);
    }
    on(event: string, cb: (e: { data: unknown }) => void) {
      this.handlers.set(event, cb);
      return this;
    }
    loadFromHTML(items: HTMLElement[]) {
      this.el.append(...items);
    }
    destroy() {}
    getState() {
      return 'read';
    }
    getCurrentPageIndex() {
      return this.index;
    }
    getFlipController() {
      return { flip() {}, flipNext() {}, flipPrev() {} };
    }
    getBoundsRect() {
      return { left: 0, top: 0, width: 1200, height: 800, pageWidth: 600 };
    }
    private go(index: number, call: string) {
      this.calls.push(call);
      // Snap to the first page of the landscape spread, like StPageFlip.
      this.index = index <= 0 ? 0 : index % 2 === 0 ? index - 1 : index;
      this.handlers.get('flip')?.({ data: this.index });
    }
    flipNext() {
      this.go(this.index === 0 ? 1 : this.index + 2, 'flipNext');
    }
    flipPrev() {
      this.go(this.index - 2, 'flipPrev');
    }
    flip(i: number) {
      this.go(i, `flip:${i}`);
    }
    turnToPage(i: number) {
      this.go(i, `turnToPage:${i}`);
    }
  },
}));

// fake-indexeddb loses Blob methods when cloning jsdom Blobs.
vi.mock('../library/bookRepository', async (importActual) => ({
  ...(await importActual<typeof import('../library/bookRepository')>()),
  getBookFile: async (id: string) => (id === 'r' ? new Blob(['%PDF']) : undefined),
}));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  Element.prototype.scrollIntoView ??= () => {};
  // Give the reader a real viewport size.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1400 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 900 });
});

async function openReader(overrides = {}) {
  await db.books.add(makeBook({ id: 'r', title: 'Testbuch', pageCount: PAGE_COUNT, currentPage: 4, ...overrides }));
  await db.files.add({ bookId: 'r', blob: new Blob(['%PDF']) });
  const router = createMemoryRouter([{ path: '/lesen/:bookId', element: <ReaderPage /> }, { path: '/', element: <div /> }], {
    initialEntries: ['/lesen/r'],
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId('reader');
  return router;
}

// hidden: true – the toolbars may be auto-hidden after turning pages.
const pageInput = () => screen.getByRole('textbox', { name: 'Seitennummer', hidden: true });
const renderedPages = () =>
  Array.from(document.querySelectorAll('[data-page]'), (el) => Number(el.getAttribute('data-page')));

describe('ReaderPage', () => {
  it('restores the saved position and renders the page', async () => {
    await openReader({ reader: { mode: 'single', coverSingle: true, multiCount: 4 } });
    expect(pageInput()).toHaveValue('4');
    await waitFor(() => expect(renderedPages()).toEqual([4]));
  });

  it('navigates with buttons and direct page input and saves progress', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single', coverSingle: true, multiCount: 4 } });

    await user.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    expect(pageInput()).toHaveValue('5');
    await user.click(screen.getByRole('button', { name: 'Vorherige Seite' }));
    expect(pageInput()).toHaveValue('4');

    await user.clear(pageInput());
    await user.type(pageInput(), '10{Enter}');
    expect(pageInput()).toHaveValue('10');
    expect(screen.getByRole('button', { name: 'Nächste Seite' })).toBeDisabled();

    await waitFor(async () => expect(await db.books.get('r')).toMatchObject({ currentPage: 10, progress: 1 }), { timeout: 2000 });
  });

  it('switches modes, shows spreads and stores the setting per book', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single', coverSingle: true, multiCount: 4 } });
    const modes = screen.getByRole('radiogroup', { name: 'Ansichtsmodus' });

    await user.click(within(modes).getByRole('radio', { name: 'Doppelseite' }));
    // Double pages now use the page-flip view (plain variant): spread 4–5.
    await waitFor(() => expect(screen.getByTestId('flip-view')).toBeInTheDocument());
    await waitFor(() => expect(pageInput()).toHaveValue('4'));
    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen' }));
    await user.click(screen.getByRole('switch', { name: 'Titelseite einzeln anzeigen' }));
    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen schließen' }));
    // Without a single cover page the spreads are 1–2, 3–4 …
    await waitFor(() => expect(pageInput()).toHaveValue('3'));

    await user.click(within(modes).getByRole('radio', { name: 'Mehrseitig' }));
    await waitFor(() => expect(renderedPages()).toEqual([1, 2, 3, 4]));

    await user.click(within(modes).getByRole('radio', { name: 'Fortlaufend' }));
    expect(screen.getByTestId('scroll-view')).toBeInTheDocument();

    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ mode: 'scroll', coverSingle: false }));
  });

  it('jumps to a page from the page overview', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single', coverSingle: true, multiCount: 4 } });
    await user.click(screen.getByRole('button', { name: 'Seitenübersicht' }));
    const overview = screen.getByRole('dialog', { name: 'Seitenübersicht' });
    expect(within(overview).getByRole('button', { name: 'Seite 4' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(overview).getByRole('button', { name: 'Seite 7' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pageInput()).toHaveValue('7');
  });

  it('uses keyboard arrows in paged modes', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single', coverSingle: true, multiCount: 4 } });
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(pageInput()).toHaveValue('6');
    await user.keyboard('{Home}');
    expect(pageInput()).toHaveValue('1');
  });

  it('double pages with page-turn: flips, renders around the spread, centres a single last page', async () => {
    const user = userEvent.setup();
    flipMock.instances.length = 0;
    await openReader({ reader: { mode: 'double', pageTransition: 'flip', coverSingle: true } });

    await waitFor(() => expect(flipMock.instances.length).toBeGreaterThan(0));
    const flip = flipMock.instances.at(-1)!;
    expect(flip.index).toBe(3);
    await waitFor(() => expect(pageInput()).toHaveValue('4'));
    await waitFor(() => expect(renderedPages()).toEqual([2, 3, 4, 5, 6, 7, 8]));
    expect(screen.getByTestId('flip-stage').style.transform).toBe('translateX(0px)');

    await user.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    expect(flip.calls).toContain('flipNext');
    expect(pageInput()).toHaveValue('6');

    await user.clear(pageInput());
    await user.type(pageInput(), '10{Enter}');
    expect(flip.calls).toContain('turnToPage:9');
    expect(pageInput()).toHaveValue('10');
    // The last page stands alone (left of the spine) and is moved to the centre.
    expect(screen.getByTestId('flip-stage').style.transform).toMatch(/^translateX\(\d/);
    await waitFor(async () => expect(await db.books.get('r')).toMatchObject({ currentPage: 10, progress: 1 }), { timeout: 2000 });
  });

  it('a stored former book mode opens as double pages', async () => {
    await openReader({ reader: { mode: 'book' as never } });
    expect(within(screen.getByRole('radiogroup', { name: 'Ansichtsmodus' })).getByRole('radio', { name: 'Doppelseite' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('double pages can slide instead of turning', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'double', pageTransition: 'slide', coverSingle: true } });
    expect(screen.getByTestId('paged-view')).toBeInTheDocument();
    await waitFor(() => expect(renderedPages()).toEqual([4, 5]));
    await user.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    await waitFor(() => expect(renderedPages()).toEqual([6, 7]));
    // The title page alone is shown in a one-column grid, i.e. centred.
    await user.keyboard('{Home}');
    await waitFor(() => expect(renderedPages()).toEqual([1]));
    expect(document.querySelector<HTMLElement>('[data-testid="paged-view"] .grid')!.style.gridTemplateColumns).toMatch(/^repeat\(1,/);

    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen' }));
    await user.click(screen.getByRole('radio', { name: 'Blättern' }));
    await waitFor(() => expect(screen.getByTestId('flip-view')).toBeInTheDocument());
  });

  it('toggles a bookmark for the current page and manages it in the panel', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });

    await user.click(screen.getByRole('button', { name: 'Lesezeichen setzen' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lesezeichen entfernen' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('bookmark-ribbon')).toBeInTheDocument();
    expect((await db.bookmarks.toArray()).map((b) => b.page)).toEqual([4]);

    await user.click(screen.getByRole('button', { name: 'Lesezeichen anzeigen' }));
    const panel = screen.getByRole('dialog', { name: 'Lesezeichen' });
    await user.click(within(panel).getByRole('button', { name: 'Seite 4 bearbeiten' }));
    await user.clear(within(panel).getByRole('textbox', { name: 'Name des Lesezeichens' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Name des Lesezeichens' }), 'Kapitel 2');
    await user.type(within(panel).getByRole('textbox', { name: 'Notiz' }), 'Wichtige Stelle');
    await user.click(within(panel).getByRole('button', { name: 'Speichern' }));
    await waitFor(async () => expect((await db.bookmarks.toArray())[0]).toMatchObject({ title: 'Kapitel 2', note: 'Wichtige Stelle' }));

    // Jump from another page back to the bookmark.
    await user.click(within(panel).getByRole('button', { name: 'Lesezeichen schließen' }));
    await user.clear(pageInput());
    await user.type(pageInput(), '9{Enter}');
    expect(pageInput()).toHaveValue('9');
    expect(screen.queryByTestId('bookmark-ribbon')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lesezeichen anzeigen' }));
    await user.click(await screen.findByText('Kapitel 2'));
    expect(pageInput()).toHaveValue('4');

    // Toggle again removes it.
    await user.click(screen.getByRole('button', { name: 'Lesezeichen entfernen', hidden: true }));
    await waitFor(async () => expect(await db.bookmarks.count()).toBe(0));
  });

  it('applies per-book page colour and auto-hides the toolbars when paging', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    const reader = screen.getByTestId('reader');
    expect(reader).toHaveAttribute('data-page-theme', 'original');

    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen' }));
    await user.click(screen.getByRole('radio', { name: 'Nacht' }));
    expect(reader).toHaveAttribute('data-page-theme', 'dark');
    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ pageTheme: 'dark' }));
    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen schließen' }));

    // Paging by keyboard (not via the toolbar) hides the bars.
    expect(document.querySelector('header')).toHaveAttribute('aria-hidden', 'false');
    await user.keyboard('{ArrowRight}');
    expect(document.querySelector('header')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the toolbars when auto-hide is off', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single', autoHideUi: false } });
    await user.keyboard('{ArrowRight}');
    expect(document.querySelector('header')).toHaveAttribute('aria-hidden', 'false');
  });

  it('opens at the page given in the URL', async () => {
    await db.books.add(makeBook({ id: 'r', pageCount: PAGE_COUNT, currentPage: 2, reader: { mode: 'single' } }));
    const router = createMemoryRouter([{ path: '/lesen/:bookId', element: <ReaderPage /> }], { initialEntries: ['/lesen/r?seite=8'] });
    render(<RouterProvider router={router} />);
    await screen.findByTestId('reader');
    expect(pageInput()).toHaveValue('8');
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('page zoom: slider, buttons and reset apply to the document and are saved per book', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    const slider = screen.getByRole('slider', { name: 'Seitenzoom' });
    expect(slider).toHaveValue('1');

    await user.click(screen.getByRole('button', { name: 'Seite vergrößern' }));
    await user.click(screen.getByRole('button', { name: 'Seite vergrößern' }));
    expect(screen.getByRole('button', { name: /^Seitenzoom 120 %/ })).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '1.75' } });
    expect(screen.getByRole('button', { name: /^Seitenzoom 175 %/ })).toBeInTheDocument();
    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ pageZoom: 1.75 }), { timeout: 2000 });

    // The zoom stays when turning pages and switching modes.
    await user.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Ansichtsmodus' })).getByRole('radio', { name: 'Doppelseite' }));
    expect(screen.getByRole('button', { name: /^Seitenzoom 175 %/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Seitenzoom 175 %/ }));
    expect(screen.getByRole('slider', { name: 'Seitenzoom' })).toHaveValue('1');
    expect(screen.getByRole('button', { name: 'Seite verkleinern' })).toBeDisabled();
  });

  it('page zoom saved with a delay never overwrites a mode chosen right afterwards', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    await user.click(screen.getByRole('button', { name: 'Seite vergrößern' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Ansichtsmodus' })).getByRole('radio', { name: 'Fortlaufend' }));
    await new Promise((r) => setTimeout(r, 700)); // longer than the zoom save delay
    expect((await db.books.get('r'))?.reader).toMatchObject({ mode: 'scroll', pageZoom: 1.1 });
  });

  it('page section: only movable when zoomed, saved per book, reset with the zoom', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    expect(screen.getByRole('button', { name: 'Ausschnitt verschieben' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Seite vergrößern' }));
    await user.click(screen.getByRole('button', { name: 'Ausschnitt verschieben' }));
    const panel = screen.getByRole('dialog', { name: 'Ausschnitt' });
    await user.click(within(panel).getByRole('button', { name: 'Ausschnitt nach links' }));
    await user.click(within(panel).getByRole('button', { name: 'Ausschnitt nach links' }));
    await user.click(within(panel).getByRole('button', { name: 'Ausschnitt nach unten' }));
    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ pageZoom: 1.1, pageOffsetX: -0.2, pageOffsetY: 0.1 }), {
      timeout: 2000,
    });

    // Tapping elsewhere closes the panel; the section stays for the following pages.
    await user.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    expect(screen.queryByRole('dialog', { name: 'Ausschnitt' })).not.toBeInTheDocument();
    expect((await db.books.get('r'))?.reader).toMatchObject({ pageOffsetX: -0.2, pageOffsetY: 0.1 });

    await user.click(screen.getByRole('button', { name: /^Seitenzoom 110 %/ }));
    expect(screen.queryByRole('dialog', { name: 'Ausschnitt' })).not.toBeInTheDocument();
    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ pageZoom: 1, pageOffsetX: 0, pageOffsetY: 0 }), {
      timeout: 2000,
    });
  });

  it('shows the "always on" display button when the browser supports it', async () => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => Object.assign(new EventTarget(), { release: async () => {} }) } });
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    const button = screen.getByRole('button', { name: 'Display immer an' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    delete (navigator as unknown as Record<string, unknown>).wakeLock;
  });

  it('page section: automatic centring plus an own adjustment for one page, saved per book', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    await user.click(screen.getByRole('button', { name: 'Seite vergrößern' }));
    await user.click(screen.getByRole('button', { name: 'Ausschnitt verschieben' }));
    const panel = screen.getByRole('dialog', { name: 'Ausschnitt' });
    await user.click(within(panel).getByRole('radio', { name: 'Automatisch' }));
    expect(within(panel).getByRole('radio', { name: 'Seite 4' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(panel).getByRole('button', { name: 'Ausschnitt nach rechts' }));
    await waitFor(
      async () =>
        expect((await db.books.get('r'))?.reader).toMatchObject({ pageAlign: 'auto', pageOffsets: { '4': { x: 0.1, y: 0 } } }),
      { timeout: 2000 },
    );
  });

  it('explains "Display immer an" when it is switched', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => Object.assign(new EventTarget(), { release: async () => {} }) },
    });
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    await user.click(screen.getByRole('button', { name: 'Display immer an' }));
    expect(screen.getByTestId('reader-notice')).toHaveTextContent('das Display schaltet beim Lesen nicht ab');
    await user.click(screen.getByRole('button', { name: 'Display immer an' }));
    expect(screen.getByTestId('reader-notice')).toHaveTextContent('Display-Timeout des Systems');
    delete (navigator as unknown as Record<string, unknown>).wakeLock;
  });

  it('page colours: paper theme and adjustable sepia and night strength', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    const reader = screen.getByTestId('reader');
    await user.click(screen.getByRole('button', { name: 'Leseeinstellungen' }));
    await user.click(screen.getByRole('radio', { name: 'Papier' }));
    expect(reader).toHaveAttribute('data-page-theme', 'paper');

    await user.click(screen.getByRole('radio', { name: 'Sepia' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Sepia-Stärke' }), { target: { value: '0.9' } });
    expect(reader.style.getPropertyValue('--sepia')).toBe('0.9');

    await user.click(screen.getByRole('radio', { name: 'Nacht' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Helligkeit' }), { target: { value: '0.6' } });
    expect(reader.style.getPropertyValue('--night')).toBe('0.6');
    await waitFor(async () => expect((await db.books.get('r'))?.reader).toMatchObject({ pageTheme: 'dark', sepiaStrength: 0.9, nightBrightness: 0.6 }), {
      timeout: 2000,
    });
  });

  it('searches the book and jumps to a hit', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    await user.click(screen.getByRole('button', { name: 'Im Buch suchen' }));
    const panel = screen.getByRole('dialog', { name: 'Suche' });
    await user.type(within(panel).getByRole('searchbox', { name: 'Im Buch suchen' }), 'schatz{Enter}');
    await within(panel).findByText('1 Treffer');
    await user.click(within(panel).getByRole('button', { name: /S\. 7/ }));
    expect(screen.queryByRole('dialog', { name: 'Suche' })).not.toBeInTheDocument();
    expect(pageInput()).toHaveValue('7');
  });

  it('shows the PDF table of contents and jumps to a chapter', async () => {
    const user = userEvent.setup();
    await openReader({ reader: { mode: 'single' } });
    await user.click(screen.getByRole('button', { name: 'Seitenübersicht' }));
    const overview = screen.getByRole('dialog', { name: 'Seitenübersicht' });
    await user.click(await within(overview).findByRole('radio', { name: 'Kapitel' }));
    const toc = within(overview).getByRole('navigation', { name: 'Inhaltsverzeichnis' });
    // Current page 4 lies in chapter one (pages 1–5).
    expect(within(toc).getByRole('button', { name: /Kapitel Eins/ })).toHaveAttribute('aria-current', 'location');
    await user.click(within(toc).getByRole('button', { name: /Kapitel Zwei/ }));
    expect(pageInput()).toHaveValue('6');
  });

  it('shows an error for missing books', async () => {
    const router = createMemoryRouter([{ path: '/lesen/:bookId', element: <ReaderPage /> }], { initialEntries: ['/lesen/x'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText('Dieses Buch existiert nicht mehr.')).toBeInTheDocument();
  });
});
