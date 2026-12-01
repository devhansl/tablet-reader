import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  GalleryThumbnails,
  LayoutGrid,
  Maximize,
  Minimize,
  RectangleVertical,
  ScrollText,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  Move,
  Search,
  Crop,
  Sun,
} from 'lucide-react';
import type { PageAlign, PageOffset, ReaderMode, ReaderSettings } from '../db/types';
import { IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { PAGE_ZOOM_MAX, PAGE_ZOOM_MIN, PAGE_ZOOM_STEP } from './layout';
import { PageSectionControl, type SectionPatch } from './PageSectionControl';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { WakeLockState } from './useWakeLock';

const PAGE_ZOOM_BUTTON_STEP = 0.1;

const MODE_OPTIONS = [
  { value: 'single' as ReaderMode, label: 'Einzelseite', icon: RectangleVertical },
  { value: 'double' as ReaderMode, label: 'Doppelseite', icon: BookOpen },
  { value: 'multi' as ReaderMode, label: 'Mehrseitig', icon: LayoutGrid },
  { value: 'scroll' as ReaderMode, label: 'Fortlaufend', icon: ScrollText },
];

const barClass = 'absolute inset-x-0 z-20 flex items-center gap-3 border-border bg-surface/92 backdrop-blur-md transition-all duration-200';

interface TopBarProps {
  visible: boolean;
  title: string;
  author: string;
  settings: ReaderSettings;
  onSettingsChange: (patch: Partial<ReaderSettings>) => void;
  bookmarked: boolean;
  onToggleBookmark: () => void;
  onOpenBookmarks: () => void;
  onOpenOverview: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
  /** "Always on": keep the display awake while reading. */
  wakeLock: WakeLockState;
}

export function ReaderTopBar(props: TopBarProps) {
  const { visible, title, author, settings, onSettingsChange, fullscreen, wakeLock } = props;
  return (
    <header
      className={`${barClass} top-0 border-b px-3 py-2.5 ${visible ? '' : 'pointer-events-none -translate-y-full opacity-0'}`}
      style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
      aria-hidden={!visible}
    >
      <Link
        to="/"
        aria-label="Zur Bibliothek"
        title="Zur Bibliothek"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-2"
      >
        <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {author && <div className="truncate text-sm text-muted">{author}</div>}
      </div>
      <IconButton
        icon={props.bookmarked ? BookmarkCheck : Bookmark}
        label={props.bookmarked ? 'Lesezeichen entfernen' : 'Lesezeichen setzen'}
        aria-pressed={props.bookmarked}
        className={props.bookmarked ? 'text-accent [&_svg]:fill-current' : ''}
        onClick={props.onToggleBookmark}
      />
      <IconButton icon={BookMarked} label="Lesezeichen anzeigen" onClick={props.onOpenBookmarks} />
      <IconButton icon={Search} label="Im Buch suchen" onClick={props.onOpenSearch} />
      <div className="mx-1 h-8 w-px shrink-0 bg-border" />
      <SegmentedControl label="Ansichtsmodus" value={settings.mode} options={MODE_OPTIONS} onChange={(mode) => onSettingsChange({ mode })} iconOnly />
      <IconButton icon={GalleryThumbnails} label="Seitenübersicht" onClick={props.onOpenOverview} />
      <IconButton icon={SlidersHorizontal} label="Leseeinstellungen" onClick={props.onOpenSettings} />
      {wakeLock.supported && (
        <IconButton
          icon={Sun}
          label="Display immer an"
          title={
            wakeLock.enabled && wakeLock.failed
              ? 'Display immer an – vom System abgelehnt (z. B. Energiesparmodus)'
              : wakeLock.enabled
                ? 'Display immer an: ein (tippen zum Ausschalten)'
                : 'Display immer an: aus – es gilt das System-Timeout'
          }
          aria-pressed={wakeLock.enabled}
          active={wakeLock.enabled && !wakeLock.failed}
          className={wakeLock.enabled && wakeLock.failed ? 'text-amber-500' : ''}
          onClick={wakeLock.toggle}
        />
      )}
      {fullscreen.supported && (
        <IconButton icon={fullscreen.active ? Minimize : Maximize} label={fullscreen.active ? 'Vollbild beenden' : 'Vollbild'} onClick={fullscreen.toggle} />
      )}
    </header>
  );
}

interface BottomBarProps {
  visible: boolean;
  firstPage: number;
  lastPage: number;
  pageCount: number;
  progress: number;
  /** Page zoom for the whole document (1 = fit), works in every mode. */
  pageZoom: number;
  /** Margins are removed automatically (each page zoomed to its content). */
  pageFit: boolean;
  /** Section of the zoomed pages (-1..1 per axis), the same for every page. */
  /** Section settings (mode, section for all pages, single-page adjustments). */
  section: { align: PageAlign; offsetX: number; offsetY: number; offsets: Record<string, PageOffset> };
  /** Pages currently visible, offered for single-page adjustment. */
  visiblePages: readonly number[];
  doc: PDFDocumentProxy;
  /** width / height of the pages (for the section mini page). */
  aspect: number;
  onPageViewChange: (patch: SectionPatch & { pageZoom?: number; pageFit?: boolean }) => void;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onGoTo: (page: number) => void;
}

export function ReaderBottomBar(props: BottomBarProps) {
  const { visible, firstPage, lastPage, pageCount, progress, pageZoom, canPrev, canNext, onPrev, onNext, onGoTo } = props;
  const onPageZoomChange = (zoom: number) => props.onPageViewChange({ pageZoom: zoom });
  const [sectionOpen, setSectionOpen] = useState(false);
  const fit = props.pageFit;
  const canMove = pageZoom > PAGE_ZOOM_MIN && !fit;
  useEffect(() => {
    if (!visible || !canMove) setSectionOpen(false);
  }, [visible, canMove]);
  const zoomPercent = Math.round(pageZoom * 100);
  const [input, setInput] = useState(String(firstPage));
  const [slider, setSlider] = useState<number | null>(null);

  useEffect(() => setInput(String(firstPage)), [firstPage]);

  const commitInput = () => {
    const value = Number.parseInt(input, 10);
    if (Number.isFinite(value)) onGoTo(Math.min(pageCount, Math.max(1, value)));
    else setInput(String(firstPage));
  };

  const pageLabel = lastPage > firstPage ? `${firstPage}–${lastPage}` : String(firstPage);

  return (
    <footer
      className={`${barClass} bottom-0 border-t px-4 py-3 ${visible ? '' : 'pointer-events-none translate-y-full opacity-0'}`}
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      aria-hidden={!visible}
    >
      <IconButton icon={ChevronLeft} label="Vorherige Seite" onClick={onPrev} disabled={!canPrev} size="lg" />
      <div className="relative flex min-w-0 flex-1 items-center">
        {slider !== null && (
          <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 rounded-lg bg-text px-3 py-1.5 text-sm font-medium text-bg tabular-nums">
            Seite {slider}
          </div>
        )}
        <input
          type="range"
          min={1}
          max={Math.max(1, pageCount)}
          value={slider ?? firstPage}
          aria-label="Seite wählen"
          className="h-11 w-full cursor-pointer accent-[var(--c-accent)]"
          onChange={(e) => setSlider(Number(e.target.value))}
          onPointerUp={() => {
            if (slider !== null) onGoTo(slider);
            setSlider(null);
          }}
          onKeyUp={() => {
            if (slider !== null) onGoTo(slider);
            setSlider(null);
          }}
        />
      </div>
      <form
        className="flex shrink-0 items-center gap-2 text-sm text-muted"
        onSubmit={(e) => {
          e.preventDefault();
          commitInput();
        }}
      >
        <span>Seite</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Seitennummer"
          value={input}
          onChange={(e) => setInput(e.target.value.replace(/\D/g, ''))}
          onBlur={commitInput}
          onFocus={(e) => e.target.select()}
          className="h-10 w-16 rounded-lg border border-border bg-bg text-center text-base text-text tabular-nums outline-none focus:border-accent"
        />
        <span className="tabular-nums">
          von {pageCount}
          {lastPage > firstPage && <span className="sr-only"> (angezeigt: {pageLabel})</span>}
        </span>
        <span className="ml-2 w-12 text-right tabular-nums">{Math.round(progress * 100)} %</span>
      </form>
      <div className="mx-1 h-8 w-px shrink-0 bg-border" />
      <div className="relative flex shrink-0 items-center" role="group" aria-label="Seitenzoom">
        <IconButton
          icon={Crop}
          label="Ränder automatisch entfernen"
          title={fit ? 'Ränder automatisch entfernen: ein' : 'Ränder automatisch entfernen'}
          aria-pressed={fit}
          active={fit}
          onClick={() => props.onPageViewChange({ pageFit: !fit })}
        />
        <IconButton
          icon={ZoomOut}
          label="Seite verkleinern"
          onClick={() => onPageZoomChange(pageZoom - PAGE_ZOOM_BUTTON_STEP)}
          disabled={fit || pageZoom <= PAGE_ZOOM_MIN}
        />
        <input
          type="range"
          min={PAGE_ZOOM_MIN}
          max={PAGE_ZOOM_MAX}
          step={PAGE_ZOOM_STEP}
          value={pageZoom}
          aria-label="Seitenzoom"
          aria-valuetext={fit ? 'automatisch' : `${zoomPercent} %`}
          disabled={fit}
          className="h-11 w-28 cursor-pointer accent-[var(--c-accent)] disabled:opacity-35 lg:w-36"
          onChange={(e) => onPageZoomChange(Number(e.target.value))}
        />
        <IconButton
          icon={ZoomIn}
          label="Seite vergrößern"
          onClick={() => onPageZoomChange(pageZoom + PAGE_ZOOM_BUTTON_STEP)}
          disabled={fit || pageZoom >= PAGE_ZOOM_MAX}
        />
        <button
          type="button"
          onClick={() => props.onPageViewChange({ pageZoom: 1, pageOffsetX: 0, pageOffsetY: 0, pageFit: false })}
          title="Seitenzoom zurücksetzen"
          aria-label={fit ? 'Seitenzoom automatisch, zurücksetzen' : `Seitenzoom ${zoomPercent} %, zurücksetzen`}
          className="h-10 w-14 shrink-0 rounded-full text-sm tabular-nums hover:bg-surface-2"
        >
          {fit ? 'Auto' : `${zoomPercent} %`}
        </button>
        <span data-section-toggle className="contents">
          <IconButton
            icon={Move}
            label="Ausschnitt verschieben"
            title={fit ? 'Beim automatischen Randentfernen nicht nötig' : canMove ? 'Ausschnitt verschieben' : 'Zum Verschieben erst vergrößern'}
            active={sectionOpen}
            aria-expanded={sectionOpen}
            disabled={!canMove}
            onClick={() => setSectionOpen((v) => !v)}
          />
        </span>
        {sectionOpen && (
          <PageSectionControl
            doc={props.doc}
            zoom={pageZoom}
            align={props.section.align}
            offsetX={props.section.offsetX}
            offsetY={props.section.offsetY}
            offsets={props.section.offsets}
            pages={props.visiblePages}
            aspect={props.aspect}
            onChange={props.onPageViewChange}
            onClose={() => setSectionOpen(false)}
          />
        )}
      </div>
      <IconButton icon={ChevronRight} label="Nächste Seite" onClick={onNext} disabled={!canNext} size="lg" />
    </footer>
  );
}
