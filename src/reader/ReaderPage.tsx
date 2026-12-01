import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, Info, Loader2 } from 'lucide-react';
import { db } from '../db/db';
import type { Book, ReaderSettings } from '../db/types';
import { saveReaderSettings, saveReadingPosition } from '../library/bookRepository';
import { addBookmark, toggleBookmark } from '../bookmarks/bookmarkRepository';
import { useReadingTracker } from '../stats/useReadingTracker';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { buildGroups, clamp, FLIP_DURATION, groupIndexOf, isFlipMode, isSelfPaging, progressFor, resolveSettings } from './layout';
import { useFullscreen, usePdfDocument } from './hooks';
import { useWakeLock } from './useWakeLock';
import { useSleepGuard } from './useSleepGuard';
import { InfoOverlay, useInfoPrefs } from './infoOverlay';
import { SleepGuardPrompt } from './SleepGuardPrompt';
import { useReadAloud } from './readAloud';
import { naturalSpeaker, systemSpeaker, systemVoiceSupported, unlockAudio, warmUpNaturalVoice } from '../tts/speakers';
import { findVoice, installedVoices } from '../tts/voiceFiles';
import { PLAYER_HEIGHT, ReadAloudPlayer } from './ReadAloudPlayer';
import { useVoicePrefs } from '../tts/voicePrefs';
import { PageCanvas } from './PageCanvas';
import { attachDetectionStore } from './contentBox';
import { PagedView } from './PagedView';
import { ScrollView, type ScrollHandle } from './ScrollView';
import { FlipView, type FlipHandle } from './FlipView';
import { PageOverview } from './PageOverview';
import { ReaderBottomBar, ReaderTopBar } from './ReaderToolbars';
import { BookmarksPanel, ReaderSettingsPanel } from './ReaderPanels';
import { SearchPanel } from './SearchPanel';

const SAVE_DELAY = 600;

type Panel = 'overview' | 'bookmarks' | 'settings' | 'search' | null;

const noop = () => {};
const NOTICE_MS = 3500;

function CenterMessage({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center text-muted">{children}</div>;
}

export function ReaderPage() {
  const { bookId = '' } = useParams();
  const [book, setBook] = useState<Book | null | undefined>(undefined);
  // Deep link to a page (e.g. from the bookmark overview): read once, then drop it from the URL.
  const [searchParams, setSearchParams] = useSearchParams();
  const [startPage] = useState(() => Number.parseInt(searchParams.get('seite') ?? '', 10) || null);
  useEffect(() => {
    if (searchParams.has('seite')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    void db.books.get(bookId).then((b) => active && setBook(b ?? null));
    return () => {
      active = false;
    };
  }, [bookId]);

  if (book === undefined) return <CenterMessage>{null}</CenterMessage>;
  if (book === null)
    return (
      <CenterMessage>
        <AlertCircle size={32} aria-hidden="true" />
        <p>Dieses Buch existiert nicht mehr.</p>
        <Link to="/" className="text-accent underline">
          Zur Bibliothek
        </Link>
      </CenterMessage>
    );
  return <ReaderLoader key={book.id} book={book} startPage={startPage} />;
}

function ReaderLoader({ book, startPage }: { book: Book; startPage: number | null }) {
  const pdf = usePdfDocument(book.id);
  if (pdf.status === 'loading')
    return (
      <CenterMessage>
        <Loader2 size={32} className="animate-spin" aria-hidden="true" />
        <p>{book.title} wird geöffnet …</p>
      </CenterMessage>
    );
  if (pdf.status === 'error')
    return (
      <CenterMessage>
        <AlertCircle size={32} aria-hidden="true" />
        <p>{pdf.message}</p>
        <Link to="/" className="text-accent underline">
          Zur Bibliothek
        </Link>
      </CenterMessage>
    );
  return <ReaderSession book={book} doc={pdf.doc} startPage={startPage} />;
}

function ReaderSession({ book, doc, startPage }: { book: Book; doc: PDFDocumentProxy; startPage: number | null }) {
  const pageCount = doc.numPages;
  const aspect = book.pageAspect > 0 ? book.pageAspect : 0.707;
  const [settings, setSettings] = useState<ReaderSettings>(() => resolveSettings(book.reader, window.innerWidth > window.innerHeight));
  const [page, setPage] = useState(() => clamp(startPage ?? book.currentPage, 1, pageCount));
  const [viewLast, setViewLast] = useState(page);
  const [uiVisible, setUiVisible] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const panelOpen = panel !== null;
  const fullscreen = useFullscreen();
  const wakeLock = useWakeLock();
  // Short explanation whenever "Display immer an" is switched, so the sun icon is self-explanatory.
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const toggleWakeLock = () => {
    setNotice(
      wakeLock.enabled
        ? 'Display immer an: aus – es gilt wieder das Display-Timeout des Systems.'
        : 'Display immer an: ein – das Display schaltet beim Lesen nicht ab.',
    );
    wakeLock.toggle();
  };
  // Falling-asleep protection: "Display immer an" switches itself off when nobody answers.
  const sleepGuard = useSleepGuard(wakeLock.enabled, () => {
    wakeLock.disable();
    setNotice('Display immer an wurde ausgeschaltet – es gilt wieder das Display-Timeout des Systems.');
  });
  const [info, setInfo] = useInfoPrefs();
  // The info display moves with the toolbars and stays visible next to an open side panel,
  // so changes in the reading settings show live.
  const rootRef = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState({ top: 0, bottom: 0, panel: 0 });
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const panelEl = root.querySelector('[data-panel] [role="dialog"]');
      const next = {
        top: root.querySelector('header')?.getBoundingClientRect().height ?? 0,
        bottom: root.querySelector('footer')?.getBoundingClientRect().height ?? 0,
        panel: panelEl ? panelEl.getBoundingClientRect().width : 0,
      };
      setBars((prev) => (prev.top === next.top && prev.bottom === next.bottom && prev.panel === next.panel ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [panel]);
  useEffect(() => {
    if (wakeLock.enabled && wakeLock.failed) setNotice('Display immer an wurde vom System abgelehnt (z. B. im Energiesparmodus).');
  }, [wakeLock.enabled, wakeLock.failed]);
  const scrollRef = useRef<ScrollHandle>(null);
  const flipRef = useRef<FlipHandle>(null);

  const mode = settings.mode;
  const scrollMode = mode === 'scroll';
  const flipMode = isFlipMode(mode);
  const selfPaging = isSelfPaging(mode);
  const groups = useMemo(
    () => (selfPaging ? [] : buildGroups(pageCount, mode, settings)),
    [selfPaging, pageCount, mode, settings],
  );
  const groupIndex = selfPaging ? 0 : groupIndexOf(groups, page);
  const group = groups[groupIndex] ?? [page];
  const firstVisible = selfPaging ? page : (group[0] ?? 1);
  const lastVisible = selfPaging ? Math.max(viewLast, page) : (group[group.length - 1] ?? firstVisible);
  const progress = progressFor(lastVisible, pageCount);

  // Persist the reading position (debounced, flushed on leave).
  const pendingSave = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    const save = () => saveReadingPosition(book.id, firstVisible, lastVisible, pageCount);
    pendingSave.current = save;
    const timer = window.setTimeout(() => {
      pendingSave.current = null;
      void save();
    }, SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [book.id, firstVisible, lastVisible, pageCount]);

  useEffect(() => {
    const flush = () => {
      const save = pendingSave.current;
      pendingSave.current = null;
      if (save) void save();
    };
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  // The orientation-based default is fixed on first open, so the book keeps its mode after rotating.
  useEffect(() => {
    if (!book.reader?.mode) void saveReaderSettings(book.id, settings);
    // Only once per opened book.
  }, [book.id]);

  // Latest settings, so a delayed save never writes an outdated snapshot.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const zoomSaveTimer = useRef<number | undefined>(undefined);
  const cancelZoomSave = () => {
    window.clearTimeout(zoomSaveTimer.current);
    zoomSaveTimer.current = undefined;
  };

  const updateSettings = useCallback(
    (patch: Partial<ReaderSettings>) => {
      // This save contains everything, including a pending page zoom.
      cancelZoomSave();
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        void saveReaderSettings(book.id, next);
        return next;
      });
    },
    [book.id],
  );

  // Colour sliders follow instantly; persisting is debounced to keep IndexedDB quiet.
  const setSliderSettings = useCallback(
    (patch: Partial<Pick<ReaderSettings, 'sepiaStrength' | 'nightBrightness'>>) => {
      const round = (v: number) => Math.round(v * 100) / 100;
      setSettings((prev) => ({
        ...prev,
        ...(patch.sepiaStrength !== undefined && { sepiaStrength: round(clamp(patch.sepiaStrength, 0.05, 1)) }),
        ...(patch.nightBrightness !== undefined && { nightBrightness: round(clamp(patch.nightBrightness, 0.5, 1)) }),
      }));
      cancelZoomSave();
      zoomSaveTimer.current = window.setTimeout(() => {
        zoomSaveTimer.current = undefined;
        void saveReaderSettings(book.id, settingsRef.current);
      }, 500);
    },
    [book.id],
  );
  // Leaving the book within the delay still stores the zoom.
  useEffect(
    () => () => {
      if (zoomSaveTimer.current === undefined) return;
      cancelZoomSave();
      void saveReaderSettings(book.id, settingsRef.current);
    },
    [book.id],
  );

  // Auto-Frame on/off, with a short explanation like "Display immer an".
  const toggleFit = () => {
    setNotice(
      settings.pageFit
        ? 'Auto-Frame: aus – die Seiten werden vollständig angezeigt.'
        : 'Auto-Frame: ein – breite Ränder werden entfernt, der Text füllt jede Seite.',
    );
    updateSettings({ pageFit: !settings.pageFit });
  };
  // Stored margin detections of this book are reused instead of recomputed.
  useEffect(() => attachDetectionStore(doc, book.id), [doc, book.id]);

  const goTo = useCallback(
    (target: number) => {
      const p = clamp(target, 1, pageCount);
      if (mode === 'scroll') scrollRef.current?.scrollToPage(p);
      else if (flipMode) flipRef.current?.goTo(p);
      else setPage(p);
    },
    [pageCount, mode, flipMode],
  );

  const canPrev = selfPaging ? firstVisible > 1 : groupIndex > 0;
  const canNext = selfPaging ? lastVisible < pageCount : groupIndex < groups.length - 1;

  const next = useCallback(() => {
    if (flipMode) flipRef.current?.next();
    else if (scrollMode) goTo(firstVisible + 1);
    else if (groupIndex < groups.length - 1) setPage(groups[groupIndex + 1]![0]!);
  }, [flipMode, scrollMode, goTo, firstVisible, groupIndex, groups]);

  const prev = useCallback(() => {
    if (flipMode) flipRef.current?.prev();
    else if (scrollMode) goTo(firstVisible - 1);
    else if (groupIndex > 0) setPage(groups[groupIndex - 1]![0]!);
  }, [flipMode, scrollMode, goTo, firstVisible, groupIndex, groups]);

  const closePanel = useCallback(() => setPanel(null), []);
  const toggleUi = useCallback(() => setUiVisible((v) => !v), []);
  const onViewPage = useCallback((current: number, last: number) => {
    setPage(current);
    setViewLast(last);
  }, []);

  // Keyboard navigation (paged modes; scroll mode keeps native keys).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (panelOpen || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (scrollMode) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault();
        next();
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        prev();
      } else if (e.key === 'Home') goTo(1);
      else if (e.key === 'End') goTo(pageCount);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, goTo, pageCount, scrollMode, panelOpen]);

  const activePages = useMemo(() => {
    const pages: number[] = [];
    for (let p = firstVisible; p <= lastVisible; p++) pages.push(p);
    return pages;
  }, [firstVisible, lastVisible]);

  const sessionMs = useReadingTracker(book.id, activePages);
  const [voice, setVoice] = useVoicePrefs();
  const getSpeaker = useCallback(async () => {
    if (voice.voice !== 'system') {
      const name = findVoice(voice.voice)?.name ?? '';
      if ((await installedVoices()).includes(voice.voice)) {
        try {
          await warmUpNaturalVoice(voice.voice);
          return naturalSpeaker(voice.voice, voice.rate);
        } catch (error) {
          // Never hang: say why and read with the device voice instead.
          if (!systemVoiceSupported()) throw error;
          setNotice(`Die Stimme „${name}“ konnte nicht gestartet werden (${(error as Error).message}). Es liest die Systemstimme.`);
          return systemSpeaker(voice.rate);
        }
      }
      if (!systemVoiceSupported()) throw new Error('no voice');
      setNotice(`Die Stimme „${name}“ ist noch nicht geladen (Leseeinstellungen → Vorlesen). Bis dahin liest die Systemstimme.`);
    }
    return systemSpeaker(voice.rate);
  }, [voice.voice, voice.rate]);
  // A natural voice in use is loaded shortly after opening a book, so reading aloud starts quickly.
  useEffect(() => {
    if (voice.voice === 'system') return;
    const timer = window.setTimeout(() => {
      void installedVoices().then((ids) => {
        if (ids.includes(voice.voice)) warmUpNaturalVoice(voice.voice).catch(() => {});
      });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [voice.voice]);
  const readAloud = useReadAloud({ doc, pageCount, firstVisible, lastVisible, goTo, onMessage: setNotice, getSpeaker });
  const toggleReadAloud = () => {
    // Android allows sound only when it is unlocked during the tap itself.
    if (!readAloud.speaking) unlockAudio();
    if (!readAloud.speaking) setNotice(`Vorlesen ab Seite ${firstVisible} – Blättern springt mit.`);
    readAloud.toggle();
  };
  const barBottom = uiVisible ? bars.bottom : 0;
  // The info display sits above the read-aloud player while it is shown.
  const infoInsets = { top: uiVisible ? bars.top : 0, bottom: barBottom + (readAloud.speaking ? PLAYER_HEIGHT : 0), right: panel ? bars.panel : 0 };
  const previewWidth = Math.round(Math.min(150, 200 * aspect));

  const bookmarks = useLiveQuery(() => db.bookmarks.where('bookId').equals(book.id).toArray(), [book.id]) ?? [];
  const bookmarked = bookmarks.some((b) => activePages.includes(b.page));
  const onToggleBookmark = () => void toggleBookmark(book.id, firstVisible, activePages);

  // Auto-hide the toolbars when the page changes, unless the last input was on a toolbar or panel.
  const lastInputOnToolbar = useRef(false);
  useEffect(() => {
    const onInput = (e: Event) => {
      lastInputOnToolbar.current = e.target instanceof Element && e.target.closest('header, footer, [data-panel], [role="dialog"]') !== null;
    };
    window.addEventListener('pointerdown', onInput, true);
    window.addEventListener('keydown', onInput, true);
    return () => {
      window.removeEventListener('pointerdown', onInput, true);
      window.removeEventListener('keydown', onInput, true);
    };
  }, []);
  const previousPage = useRef(firstVisible);
  useEffect(() => {
    if (previousPage.current === firstVisible) return;
    previousPage.current = firstVisible;
    if (settings.autoHideUi && !lastInputOnToolbar.current) setUiVisible(false);
  }, [firstVisible, settings.autoHideUi]);

  return (
    <div
      ref={rootRef}
      className="relative h-full overflow-hidden bg-bg"
      data-testid="reader"
      data-page-theme={settings.pageTheme}
      style={{ '--sepia': settings.sepiaStrength, '--night': settings.nightBrightness } as React.CSSProperties}
    >
      {scrollMode ? (
        <ScrollView
          ref={scrollRef}
          doc={doc}
          pageCount={pageCount}
          aspect={aspect}
          initialPage={page}
          pageFit={settings.pageFit}
          onPageChange={onViewPage}
          onToggleUi={toggleUi}
          onZoomChange={noop}
        />
      ) : flipMode ? (
        <FlipView
          ref={flipRef}
          coverSingle={settings.coverSingle}
          pageFit={settings.pageFit}
          doc={doc}
          pageCount={pageCount}
          aspect={aspect}
          initialPage={page}
          flipTime={FLIP_DURATION[settings.flipSpeed]}
          onPageChange={onViewPage}
          onToggleUi={toggleUi}
        />
      ) : (
        <PagedView
          doc={doc}
          mode={mode as 'single' | 'multi'}
          pages={group}
          aspect={aspect}
          canPrev={canPrev}
          canNext={canNext}
          onPrev={prev}
          onNext={next}
          onToggleUi={toggleUi}
          onZoomChange={noop}
          pageFit={settings.pageFit}
        />
      )}

      <ReaderTopBar
        visible={uiVisible}
        title={book.title}
        author={book.author}
        settings={settings}
        onSettingsChange={updateSettings}
        bookmarked={bookmarked}
        onToggleBookmark={onToggleBookmark}
        onOpenBookmarks={() => setPanel('bookmarks')}
        onOpenOverview={() => setPanel('overview')}
        onOpenSettings={() => setPanel('settings')}
        onOpenSearch={() => setPanel('search')}
        fullscreen={fullscreen}
        wakeLock={{ ...wakeLock, toggle: toggleWakeLock }}
        readAloud={{ speaking: readAloud.speaking, toggle: toggleReadAloud }}
      />
      <ReaderBottomBar
        visible={uiVisible}
        firstPage={firstVisible}
        lastPage={lastVisible}
        pageCount={pageCount}
        progress={progress}
        pageFit={settings.pageFit}
        onToggleFit={toggleFit}
        renderPreview={(p) => (
          <PageCanvas doc={doc} pageNumber={p} width={previewWidth} height={Math.round(previewWidth / aspect)} pagesOnScreen={8} flat />
        )}
        canPrev={canPrev}
        canNext={canNext}
        onPrev={prev}
        onNext={next}
        onGoTo={goTo}
      />

      {notice && (
        <div
          role="status"
          data-testid="reader-notice"
          className="pointer-events-none absolute top-20 left-1/2 z-30 flex max-w-[90%] -translate-x-1/2 items-center gap-3 rounded-2xl border border-border bg-surface px-5 py-3 text-sm shadow-soft"
        >
          <Info size={18} className="shrink-0 text-accent" aria-hidden="true" />
          {notice}
        </div>
      )}

      {readAloud.speaking && (
        <ReadAloudPlayer
          progress={readAloud.progress}
          bottom={barBottom}
          right={panel ? bars.panel : 0}
          onPause={readAloud.pause}
          onResume={() => {
            unlockAudio();
            readAloud.resume();
          }}
          onSkip={readAloud.skip}
          onSeek={readAloud.seek}
          onStop={readAloud.stop}
        />
      )}

      <InfoOverlay
        prefs={info}
        page={firstVisible}
        lastPage={lastVisible}
        pageCount={pageCount}
        progress={progress}
        bookTimeMs={book.readingTimeMs + sessionMs}
        insets={infoInsets}
      />

      {sleepGuard.asking && <SleepGuardPrompt secondsLeft={sleepGuard.secondsLeft} onConfirm={sleepGuard.confirm} />}

      {bookmarked && (
        <div aria-hidden="true" data-testid="bookmark-ribbon" className="bookmark-ribbon pointer-events-none absolute top-0 right-[12%] z-10" />
      )}

      {panel === 'overview' && (
        <PageOverview
          doc={doc}
          pageCount={pageCount}
          aspect={aspect}
          activePages={activePages}
          onSelect={(p) => {
            setPanel(null);
            goTo(p);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'bookmarks' && (
        <BookmarksPanel
          bookmarks={bookmarks}
          currentPage={firstVisible}
          currentBookmarked={bookmarked}
          onAdd={() => void addBookmark(book.id, firstVisible)}
          onOpen={(p) => {
            setPanel(null);
            goTo(p);
          }}
          onClose={closePanel}
        />
      )}
      {panel === 'search' && (
        <SearchPanel
          doc={doc}
          initialQuery={searchQuery}
          onQueryChange={setSearchQuery}
          onOpen={(p) => {
            setPanel(null);
            goTo(p);
          }}
          onClose={closePanel}
        />
      )}
      {panel === 'settings' && (
        <ReaderSettingsPanel
          settings={settings}
          info={info}
          onInfoChange={setInfo}
          voice={voice}
          onVoiceChange={(patch) => {
            setVoice(patch);
            // A running reading continues with the new voice from the current page.
            if (readAloud.speaking) readAloud.stop();
          }}
          // Slider values arrive continuously: shown at once, stored with a short delay.
          onChange={(patch) => ('sepiaStrength' in patch || 'nightBrightness' in patch ? setSliderSettings(patch) : updateSettings(patch))}
          onClose={closePanel}
        />
      )}
    </div>
  );
}

export { ReaderPage as Component };
