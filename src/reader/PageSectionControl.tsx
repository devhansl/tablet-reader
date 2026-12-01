import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, Undo2 } from 'lucide-react';
import type { PageAlign, PageOffset } from '../db/types';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { Button, IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { clamp, PAGE_OFFSET_STEP } from './layout';
import { centringOffset, getContentBox } from './contentBox';
import { PageCanvas } from './PageCanvas';

export interface SectionPatch {
  pageAlign?: PageAlign;
  pageOffsetX?: number;
  pageOffsetY?: number;
  pageOffsets?: Record<string, PageOffset>;
}

interface PageSectionControlProps {
  doc: PDFDocumentProxy;
  zoom: number;
  /** width / height of the pages, for the mini page. */
  aspect: number;
  align: PageAlign;
  /** Section used for all pages in mode 'all'. */
  offsetX: number;
  offsetY: number;
  /** Individual adjustments of single pages. */
  offsets: Record<string, PageOffset>;
  /** Pages currently visible (offered for individual adjustment). */
  pages: readonly number[];
  onChange: (patch: SectionPatch) => void;
  onClose: () => void;
}

type Target = 'all' | number;

const MINI_MAX_W = 150;
const MINI_MAX_H = 190;
const ALIGN_OPTIONS = [
  { value: 'all' as PageAlign, label: 'Alle gleich' },
  { value: 'auto' as PageAlign, label: 'Automatisch' },
];

/** Offset (-1..1) for a window of size `win` whose start is at `pos` inside `size`. */
function toOffset(pos: number, size: number, win: number): number {
  return size - win <= 0 ? 0 : clamp((pos / (size - win)) * 2 - 1, -1, 1);
}

/**
 * Chooses which part of the zoomed pages is visible: one section for all pages,
 * or each page's content centred automatically – plus individual adjustments
 * for single pages, which always win.
 */
export function PageSectionControl({ doc, zoom, aspect, align, offsetX, offsetY, offsets, pages, onChange, onClose }: PageSectionControlProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [target, setTarget] = useState<Target>(() => (align === 'all' ? 'all' : (pages[0] ?? 1)));
  const [autoOffset, setAutoOffset] = useState<PageOffset>({ x: 0, y: 0 });

  // Visible pages change while paging: keep the target valid.
  useEffect(() => {
    if (target !== 'all' && !pages.includes(target)) setTarget(align === 'all' ? 'all' : (pages[0] ?? 1));
  }, [pages, target, align]);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-section-toggle]')) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const previewPage = target === 'all' ? (pages[0] ?? 1) : target;
  const own = target === 'all' ? undefined : offsets[String(target)];

  // Where automatic centring puts this page (shown when it has no own adjustment).
  useEffect(() => {
    if (align !== 'auto' || target === 'all') return;
    let active = true;
    void getContentBox(doc, target).then((box) => active && setAutoOffset(centringOffset(box, zoom)));
    return () => {
      active = false;
    };
  }, [doc, target, zoom, align]);

  const current: PageOffset =
    target === 'all' ? { x: offsetX, y: offsetY } : (own ?? (align === 'auto' ? autoOffset : { x: offsetX, y: offsetY }));

  const set = (next: PageOffset) => {
    const value = { x: clamp(next.x, -1, 1), y: clamp(next.y, -1, 1) };
    if (target === 'all') onChange({ pageOffsetX: value.x, pageOffsetY: value.y });
    else onChange({ pageOffsets: { ...offsets, [String(target)]: value } });
  };

  const removeOwn = () => {
    if (target === 'all') return;
    const rest = { ...offsets };
    delete rest[String(target)];
    onChange({ pageOffsets: rest });
  };

  const chooseAlign = (next: PageAlign) => {
    onChange({ pageAlign: next });
    if (next === 'auto' && target === 'all') setTarget(pages[0] ?? 1);
  };

  const miniW = aspect >= MINI_MAX_W / MINI_MAX_H ? MINI_MAX_W : MINI_MAX_H * aspect;
  const miniH = miniW / aspect;
  const winW = miniW / zoom;
  const winH = miniH / zoom;
  const winLeft = ((miniW - winW) * (1 + current.x)) / 2;
  const winTop = ((miniH - winH) * (1 + current.y)) / 2;

  const moveTo = (clientX: number, clientY: number) => {
    const rect = miniRef.current?.getBoundingClientRect();
    if (!rect) return;
    // The pointer becomes the centre of the visible section.
    set({ x: toOffset(clientX - rect.left - winW / 2, miniW, winW), y: toOffset(clientY - rect.top - winH / 2, miniH, winH) });
  };
  const step = (dx: number, dy: number) => set({ x: current.x + dx * PAGE_OFFSET_STEP, y: current.y + dy * PAGE_OFFSET_STEP });

  const targets: Target[] = [...(align === 'all' ? (['all'] as const) : []), ...pages];
  const hint =
    target === 'all'
      ? 'Gilt für alle Seiten ohne eigene Anpassung.'
      : own
        ? `Eigene Anpassung für Seite ${target}.`
        : align === 'auto'
          ? `Seite ${target} wird automatisch zentriert. Verschieben legt eine eigene Anpassung an.`
          : `Seite ${target} folgt „Alle Seiten“. Verschieben legt eine eigene Anpassung an.`;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Ausschnitt"
      className="absolute right-0 bottom-full mb-3 w-[23rem] rounded-2xl border border-border bg-surface p-4 text-text shadow-soft"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="font-medium">Ausschnitt</div>
        <SegmentedControl label="Ausrichtung" value={align} options={ALIGN_OPTIONS} onChange={chooseAlign} />
      </div>

      <div role="radiogroup" aria-label="Anpassen für" className="mb-3 flex flex-wrap gap-1.5">
        {targets.map((t) => {
          const selected = t === target;
          const hasOwn = t !== 'all' && !!offsets[String(t)];
          return (
            <button
              key={String(t)}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setTarget(t)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors ${
                selected ? 'border-accent bg-accent text-accent-contrast' : 'border-border text-muted hover:text-text'
              }`}
            >
              {t === 'all' ? 'Alle Seiten' : `Seite ${t}`}
              {hasOwn && <span className={`h-1.5 w-1.5 rounded-full ${selected ? 'bg-accent-contrast' : 'bg-accent'}`} aria-label="eigene Anpassung" />}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-4">
        <div
          ref={miniRef}
          role="slider"
          aria-label="Ausschnitt auf der Seite"
          aria-valuetext={`horizontal ${Math.round(current.x * 100)}, vertikal ${Math.round(current.y * 100)}`}
          aria-valuenow={Math.round(current.x * 100)}
          tabIndex={0}
          className="relative shrink-0 cursor-grab touch-none overflow-hidden rounded-sm bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] active:cursor-grabbing"
          style={{ width: miniW, height: miniH }}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            moveTo(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => dragging.current && moveTo(e.clientX, e.clientY)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          onKeyDown={(e) => {
            const keys: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            const d = keys[e.key];
            if (d) {
              e.preventDefault();
              step(...d);
            }
          }}
        >
          {/* The real page, so you can see where the text is. */}
          <div className="pointer-events-none absolute inset-0">
            <PageCanvas doc={doc} pageNumber={previewPage} width={miniW} height={miniH} pagesOnScreen={30} flat />
          </div>
          <div className="pointer-events-none absolute inset-0 bg-black/25" style={{ clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${winTop}px, ${winLeft}px ${winTop}px, ${winLeft}px ${winTop + winH}px, ${winLeft + winW}px ${winTop + winH}px, ${winLeft + winW}px ${winTop}px, 0 ${winTop}px)` }} />
          <div
            data-testid="section-window"
            className="pointer-events-none absolute rounded-[2px] border-2 border-accent"
            style={{ left: winLeft, top: winTop, width: winW, height: winH }}
          />
        </div>
        <div className="grid grid-cols-3 gap-0.5" role="group" aria-label="Ausschnitt verschieben">
          <span />
          <IconButton icon={ChevronUp} label="Ausschnitt nach oben" onClick={() => step(0, -1)} disabled={current.y <= -1} />
          <span />
          <IconButton icon={ChevronLeft} label="Ausschnitt nach links" onClick={() => step(-1, 0)} disabled={current.x <= -1} />
          <IconButton icon={Crosshair} label="Ausschnitt zentrieren" onClick={() => set({ x: 0, y: 0 })} />
          <IconButton icon={ChevronRight} label="Ausschnitt nach rechts" onClick={() => step(1, 0)} disabled={current.x >= 1} />
          <span />
          <IconButton icon={ChevronDown} label="Ausschnitt nach unten" onClick={() => step(0, 1)} disabled={current.y >= 1} />
          <span />
        </div>
      </div>

      <p className="mt-3 text-sm text-muted">{hint}</p>
      {own && (
        <Button variant="ghost" icon={Undo2} className="mt-2 -ml-3 h-9" onClick={removeOwn}>
          Eigene Anpassung entfernen
        </Button>
      )}
    </div>
  );
}
