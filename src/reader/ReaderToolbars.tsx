import { useEffect, useState, type ReactNode } from 'react';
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
  Search,
  Crop,
  Sun,
  Volume2,
} from 'lucide-react';
import type { ReaderMode, ReaderSettings } from '../db/types';
import { IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import type { WakeLockState } from './useWakeLock';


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
  /** Read aloud with the device's speech output (absent when unsupported). */
  readAloud?: { speaking: boolean; toggle: () => void };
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
      {props.readAloud && (
        <IconButton
          icon={Volume2}
          label="Vorlesen"
          title={props.readAloud.speaking ? 'Vorlesen beenden' : 'Ab dieser Seite vorlesen'}
          aria-pressed={props.readAloud.speaking}
          active={props.readAloud.speaking}
          onClick={props.readAloud.toggle}
        />
      )}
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
  /** Auto-Frame: margins removed automatically on every page. */
  pageFit: boolean;
  onToggleFit: () => void;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onGoTo: (page: number) => void;
  /** Small picture of a page, shown above the slider while dragging. */
  renderPreview?: (page: number) => ReactNode;
}

/** Waits until dragging pauses briefly, so not every page passed over gets rendered. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function ReaderBottomBar(props: BottomBarProps) {
  const { visible, firstPage, lastPage, pageCount, progress, canPrev, canNext, onPrev, onNext, onGoTo } = props;
  const [input, setInput] = useState(String(firstPage));
  const [slider, setSlider] = useState<number | null>(null);
  const previewPage = useSettled(slider, 90);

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
          <div
            data-testid="slider-preview"
            className="pointer-events-none absolute bottom-full mb-4 flex -translate-x-1/2 flex-col items-center gap-2 rounded-xl bg-text p-2 text-sm font-medium text-bg tabular-nums shadow-soft"
            // Follows the slider thumb, kept inside the bar.
            style={{ left: `clamp(5rem, ${pageCount > 1 ? ((slider - 1) / (pageCount - 1)) * 100 : 50}%, calc(100% - 5rem))` }}
          >
            {props.renderPreview && previewPage !== null && <div className="overflow-hidden rounded-md bg-white">{props.renderPreview(previewPage)}</div>}
            <span className="px-1">Seite {slider}</span>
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
      <IconButton
        icon={Crop}
        label="Auto-Frame"
        title={props.pageFit ? 'Auto-Frame: ein – Ränder werden automatisch entfernt' : 'Auto-Frame: Ränder automatisch entfernen'}
        aria-pressed={props.pageFit}
        active={props.pageFit}
        onClick={props.onToggleFit}
      />
      <IconButton icon={ChevronRight} label="Nächste Seite" onClick={onNext} disabled={!canNext} size="lg" />
    </footer>
  );
}
