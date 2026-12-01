import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair } from 'lucide-react';
import { IconButton } from '../components/ui/Button';
import { clamp, PAGE_OFFSET_STEP } from './layout';

interface PageSectionControlProps {
  zoom: number;
  offsetX: number;
  offsetY: number;
  /** width / height of the pages, for the mini page. */
  aspect: number;
  onChange: (patch: { pageOffsetX?: number; pageOffsetY?: number }) => void;
  onClose: () => void;
}

const MINI_MAX_W = 150;
const MINI_MAX_H = 190;

/** Offset (-1..1) for a window of size `win` whose start is at `pos` inside `size`. */
function toOffset(pos: number, size: number, win: number): number {
  return size - win <= 0 ? 0 : clamp((pos / (size - win)) * 2 - 1, -1, 1);
}

/**
 * Chooses which part of the zoomed pages is visible – the same section on
 * every page of the document. Drag the frame on the mini page or use the arrows.
 */
export function PageSectionControl({ zoom, offsetX, offsetY, aspect, onChange, onClose }: PageSectionControlProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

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

  const miniW = aspect >= MINI_MAX_W / MINI_MAX_H ? MINI_MAX_W : MINI_MAX_H * aspect;
  const miniH = miniW / aspect;
  const winW = miniW / zoom;
  const winH = miniH / zoom;
  const winLeft = ((miniW - winW) * (1 + offsetX)) / 2;
  const winTop = ((miniH - winH) * (1 + offsetY)) / 2;

  const moveTo = (clientX: number, clientY: number) => {
    const rect = miniRef.current?.getBoundingClientRect();
    if (!rect) return;
    // The pointer becomes the centre of the visible section.
    onChange({
      pageOffsetX: toOffset(clientX - rect.left - winW / 2, miniW, winW),
      pageOffsetY: toOffset(clientY - rect.top - winH / 2, miniH, winH),
    });
  };

  const step = (dx: number, dy: number) =>
    onChange({ pageOffsetX: clamp(offsetX + dx * PAGE_OFFSET_STEP, -1, 1), pageOffsetY: clamp(offsetY + dy * PAGE_OFFSET_STEP, -1, 1) });

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Ausschnitt"
      className="absolute right-0 bottom-full mb-3 w-80 rounded-2xl border border-border bg-surface p-4 text-text shadow-soft"
    >
      <div className="mb-3">
        <div className="font-medium">Ausschnitt</div>
        <div className="text-sm text-muted">Gilt für jede Seite des Dokuments.</div>
      </div>
      <div className="flex items-center gap-4">
        <div
          ref={miniRef}
          role="slider"
          aria-label="Ausschnitt auf der Seite"
          aria-valuetext={`horizontal ${Math.round(offsetX * 100)}, vertikal ${Math.round(offsetY * 100)}`}
          aria-valuenow={Math.round(offsetX * 100)}
          tabIndex={0}
          className="relative shrink-0 cursor-grab touch-none rounded-sm bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] active:cursor-grabbing"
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
          {/* Suggested text lines, so the mini page reads as a page. */}
          <div className="absolute inset-[14%] space-y-[5%] opacity-25" aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="h-[3%] min-h-px rounded bg-neutral-500" style={{ width: `${i % 4 === 3 ? 60 : 100}%` }} />
            ))}
          </div>
          <div
            data-testid="section-window"
            className="pointer-events-none absolute rounded-[2px] border-2 border-accent bg-accent/15"
            style={{ left: winLeft, top: winTop, width: winW, height: winH }}
          />
        </div>
        <div className="grid grid-cols-3 gap-0.5" role="group" aria-label="Ausschnitt verschieben">
          <span />
          <IconButton icon={ChevronUp} label="Ausschnitt nach oben" onClick={() => step(0, -1)} disabled={offsetY <= -1} />
          <span />
          <IconButton icon={ChevronLeft} label="Ausschnitt nach links" onClick={() => step(-1, 0)} disabled={offsetX <= -1} />
          <IconButton icon={Crosshair} label="Ausschnitt zentrieren" onClick={() => onChange({ pageOffsetX: 0, pageOffsetY: 0 })} disabled={offsetX === 0 && offsetY === 0} />
          <IconButton icon={ChevronRight} label="Ausschnitt nach rechts" onClick={() => step(1, 0)} disabled={offsetX >= 1} />
          <span />
          <IconButton icon={ChevronDown} label="Ausschnitt nach unten" onClick={() => step(0, 1)} disabled={offsetY >= 1} />
          <span />
        </div>
      </div>
    </div>
  );
}
