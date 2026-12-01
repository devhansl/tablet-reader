import { useEffect, type ReactNode } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import type { Bookmark, FlipSpeed, PageTheme, ReaderSettings } from '../db/types';
import { Button, IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { BookmarkItem } from '../bookmarks/BookmarkItem';
import { sortBookmarks } from '../bookmarks/bookmarkRepository';
import type { InfoHorizontal, InfoItem, InfoPrefs, InfoVertical } from './infoOverlay';
import type { VoicePrefs } from '../tts/voicePrefs';
import { ReadAloudSettings } from '../tts/ReadAloudSettings';

export function SidePanel({
  title,
  onClose,
  children,
  dim = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Darken the page behind the panel; off where changes should be seen live. */
  dim?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-30 flex justify-end" data-panel>
      <div className={`absolute inset-0 ${dim ? 'bg-black/30' : ''}`} onClick={onClose} aria-hidden="true" data-testid="panel-backdrop" />
      <section
        role="dialog"
        aria-label={title}
        className="relative flex h-full w-[28rem] max-w-full flex-col border-l border-border bg-surface shadow-soft"
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-center justify-between border-b border-border py-3 pr-3 pl-6">
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
          <IconButton icon={X} label={`${title} schließen`} onClick={onClose} />
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </section>
    </div>
  );
}

interface BookmarksPanelProps {
  bookmarks: readonly Bookmark[];
  currentPage: number;
  currentBookmarked: boolean;
  onAdd: () => void;
  onOpen: (page: number) => void;
  onClose: () => void;
}

export function BookmarksPanel({ bookmarks, currentPage, currentBookmarked, onAdd, onOpen, onClose }: BookmarksPanelProps) {
  const sorted = sortBookmarks(bookmarks);
  return (
    <SidePanel title="Lesezeichen" onClose={onClose}>
      <div className="border-b border-border p-4">
        <Button icon={BookmarkPlus} variant="primary" className="w-full" onClick={onAdd} disabled={currentBookmarked}>
          {currentBookmarked ? `Seite ${currentPage} ist markiert` : `Seite ${currentPage} hinzufügen`}
        </Button>
      </div>
      {sorted.length === 0 ? (
        <p className="p-6 text-sm leading-relaxed text-muted">
          Noch keine Lesezeichen in diesem Buch. Tippe oben auf das Lesezeichen-Symbol, um die aktuelle Seite zu markieren.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {sorted.map((b) => (
            <li key={b.id} className={b.page === currentPage ? 'bg-surface-2/60' : undefined}>
              <BookmarkItem bookmark={b} onOpen={() => onOpen(b.page)} />
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}

const PAGE_THEMES = [
  { value: 'original' as PageTheme, label: 'Original' },
  { value: 'paper' as PageTheme, label: 'Papier' },
  { value: 'sepia' as PageTheme, label: 'Sepia' },
  { value: 'dark' as PageTheme, label: 'Nacht' },
];
const FLIP_SPEEDS = [
  { value: 'fast' as FlipSpeed, label: 'Schnell' },
  { value: 'normal' as FlipSpeed, label: 'Normal' },
  { value: 'slow' as FlipSpeed, label: 'Langsam' },
];
const MULTI_OPTIONS = [
  { value: '2', label: '2 Seiten' },
  { value: '3', label: '3 Seiten' },
  { value: '4', label: '4 Seiten' },
  { value: '6', label: '6 Seiten' },
];

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5 px-6 py-5">
      <div>
        <div className="font-medium">{label}</div>
        {hint && <div className="text-sm text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Slider({
  label,
  min,
  max,
  value,
  left,
  right,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  left: string;
  right: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="pt-2">
      <input
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={value}
        aria-label={label}
        aria-valuetext={`${Math.round(((value - min) / (max - min)) * 100)} %`}
        className="h-10 w-full cursor-pointer accent-[var(--c-accent)]"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="flex justify-between text-xs text-muted">
        <span>{left}</span>
        <span>{label}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 px-6 py-5">
      <span className="font-medium">{label}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden="true"
        className="relative h-7 w-12 shrink-0 rounded-full bg-border transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

interface SettingsPanelProps {
  settings: ReaderSettings;
  info: InfoPrefs;
  onInfoChange: (patch: Partial<InfoPrefs>) => void;
  voice: VoicePrefs;
  onVoiceChange: (patch: Partial<VoicePrefs>) => void;
  onChange: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

/** Per-book reader settings. */
export function ReaderSettingsPanel({ settings, info, onInfoChange, voice, onVoiceChange, onChange, onClose }: SettingsPanelProps) {
  return (
    <SidePanel title="Leseeinstellungen" onClose={onClose} dim={false}>
      <p className="px-6 pt-5 text-sm text-muted">Die Einstellungen gelten für dieses Buch.</p>
      <div className="divide-y divide-border">
        <Row label="Seitenfarbe" hint="Papier wirkt wie mattes Buchpapier, Sepia schont die Augen, Nacht invertiert die Seiten.">
          <SegmentedControl label="Seitenfarbe" value={settings.pageTheme} options={PAGE_THEMES} onChange={(pageTheme) => onChange({ pageTheme })} />
          {settings.pageTheme === 'sepia' && (
            <Slider
              label="Sepia-Stärke"
              min={0.05}
              max={1}
              value={settings.sepiaStrength}
              left="kaum"
              right="kräftig"
              onChange={(sepiaStrength) => onChange({ sepiaStrength })}
            />
          )}
          {settings.pageTheme === 'dark' && (
            <Slider
              label="Helligkeit"
              min={0.5}
              max={1}
              value={settings.nightBrightness}
              left="dunkel"
              right="hell"
              onChange={(nightBrightness) => onChange({ nightBrightness })}
            />
          )}
        </Row>
        <Switch label="Leisten beim Blättern ausblenden" checked={settings.autoHideUi} onChange={(autoHideUi) => onChange({ autoHideUi })} />
        {settings.mode === 'double' && (
          <Switch label="Titelseite einzeln anzeigen" checked={settings.coverSingle} onChange={(coverSingle) => onChange({ coverSingle })} />
        )}
        {settings.mode === 'multi' && (
          <Row label="Seiten pro Ansicht">
            <SegmentedControl
              label="Seiten pro Ansicht"
              value={String(settings.multiCount)}
              options={MULTI_OPTIONS}
              onChange={(v) => onChange({ multiCount: Number(v) as ReaderSettings['multiCount'] })}
            />
          </Row>
        )}
        {settings.mode === 'double' && (
          <Row label="Blättergeschwindigkeit">
            <SegmentedControl label="Blättergeschwindigkeit" value={settings.flipSpeed} options={FLIP_SPEEDS} onChange={(flipSpeed) => onChange({ flipSpeed })} />
          </Row>
        )}
      </div>
      <InfoSettings info={info} onChange={onInfoChange} />
      <ReadAloudSettings voice={voice} onChange={onVoiceChange} />
    </SidePanel>
  );
}

const INFO_ITEMS: Array<{ key: InfoItem; label: string }> = [
  { key: 'pages', label: 'Seitenzahl (x / y)' },
  { key: 'percent', label: 'Fortschritt in Prozent' },
  { key: 'bookTime', label: 'Lesezeit in diesem Buch' },
];
const INFO_VERTICAL = [
  { value: 'top' as InfoVertical, label: 'Oben' },
  { value: 'bottom' as InfoVertical, label: 'Unten' },
];
const INFO_HORIZONTAL = [
  { value: 'left' as InfoHorizontal, label: 'Links' },
  { value: 'center' as InfoHorizontal, label: 'Mitte' },
  { value: 'right' as InfoHorizontal, label: 'Rechts' },
];

/** Info display over the page (shown while the toolbars are hidden); the same for all books. */
function InfoSettings({ info, onChange }: { info: InfoPrefs; onChange: (patch: Partial<InfoPrefs>) => void }) {
  const anyShown = Object.values(info.items).some(Boolean);
  return (
    <section aria-labelledby="info-heading" className="mt-2 border-t-8 border-surface-2">
      <h3 id="info-heading" className="px-6 pt-5 font-semibold">
        Info-Anzeige
      </h3>
      <p className="px-6 pt-1 text-sm text-muted">Erscheint über der Seite, wenn die Leisten ausgeblendet sind. Gilt für alle Bücher.</p>
      <div className="divide-y divide-border">
        {INFO_ITEMS.map(({ key, label }) => (
          <Switch key={key} label={label} checked={info.items[key]} onChange={(v) => onChange({ items: { ...info.items, [key]: v } })} />
        ))}
        {anyShown && (
          <>
            <Row label="Position">
              <div className="flex flex-wrap gap-2">
                <SegmentedControl label="Position vertikal" value={info.vertical} options={INFO_VERTICAL} onChange={(vertical) => onChange({ vertical })} />
                <SegmentedControl label="Position horizontal" value={info.horizontal} options={INFO_HORIZONTAL} onChange={(horizontal) => onChange({ horizontal })} />
              </div>
            </Row>
            <Row label="Darstellung">
              <Slider label="Deckkraft" min={0.2} max={1} value={info.opacity} left="dezent" right="deutlich" onChange={(opacity) => onChange({ opacity })} />
              <Slider label="Textgröße" min={0.8} max={1.8} value={info.size} left="klein" right="groß" onChange={(size) => onChange({ size })} />
            </Row>
          </>
        )}
      </div>
    </section>
  );
}
