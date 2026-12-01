import { memo, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { IconButton } from '../components/ui/Button';
import { useInView } from './hooks';
import { PageCanvas } from './PageCanvas';

const THUMB_WIDTH = 150;

interface PageOverviewProps {
  doc: PDFDocumentProxy;
  pageCount: number;
  aspect: number;
  activePages: readonly number[];
  onSelect: (page: number) => void;
  onClose: () => void;
}

const Thumbnail = memo(function Thumbnail({
  doc,
  page,
  aspect,
  active,
  onSelect,
}: {
  doc: PDFDocumentProxy;
  page: number;
  aspect: number;
  active: boolean;
  onSelect: (page: number) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const inView = useInView(ref, '400px');
  const height = THUMB_WIDTH / aspect;

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onSelect(page)}
      aria-label={`Seite ${page}`}
      aria-current={active ? 'page' : undefined}
      data-active={active || undefined}
      className="group flex flex-col items-center gap-2"
    >
      <div
        className={`rounded-sm p-1 transition-colors ${active ? 'bg-accent' : 'group-hover:bg-surface-2'}`}
        style={{ width: THUMB_WIDTH + 8, height: height + 8 }}
      >
        {inView ? (
          <PageCanvas doc={doc} pageNumber={page} width={THUMB_WIDTH} height={height} pagesOnScreen={40} />
        ) : (
          <div className="h-full w-full bg-white/80" />
        )}
      </div>
      <span className={`text-xs tabular-nums ${active ? 'font-semibold text-text' : 'text-muted'}`}>{page}</span>
    </button>
  );
});

export function PageOverview({ doc, pageCount, aspect, activePages, onSelect, onClose }: PageOverviewProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

  useEffect(() => {
    gridRef.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'center' });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Only on open; onClose is stable enough for the lifetime of the overlay.
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label="Seitenübersicht" className="absolute inset-0 z-30 flex flex-col bg-bg/97 backdrop-blur">
      <div className="flex items-center justify-between border-b border-border py-3 pr-4 pl-8" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <h2 className="font-serif text-xl font-semibold">Seitenübersicht</h2>
        <IconButton icon={X} label="Seitenübersicht schließen" onClick={onClose} />
      </div>
      <div ref={gridRef} className="flex-1 overflow-y-auto px-8 py-8">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] justify-items-center gap-x-4 gap-y-8">
          {pages.map((page) => (
            <Thumbnail key={page} doc={doc} page={page} aspect={aspect} active={activePages.includes(page)} onSelect={onSelect} />
          ))}
        </div>
      </div>
    </div>
  );
}
