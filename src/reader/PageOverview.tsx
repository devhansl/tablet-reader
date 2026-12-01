import { memo, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { loadOutline, type OutlineEntry } from './docNavigation';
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
  const [tab, setTab] = useState<'pages' | 'toc'>('pages');
  const [outline, setOutline] = useState<OutlineEntry[] | null>(null);

  useEffect(() => {
    let active = true;
    void loadOutline(doc)
      .catch(() => [])
      .then((entries) => active && setOutline(entries));
    return () => {
      active = false;
    };
  }, [doc]);

  useEffect(() => {
    if (tab === 'pages') gridRef.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'center' });
  }, [tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Only on open; onClose is stable enough for the lifetime of the overlay.
  }, []);

  // The chapter containing the current page: the last entry starting at or before it.
  const current = activePages[0] ?? 1;
  const currentChapter = outline?.reduce<number>((found, entry, i) => (entry.page !== null && entry.page <= current ? i : found), -1) ?? -1;
  const hasToc = (outline?.length ?? 0) > 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="Seitenübersicht" className="absolute inset-0 z-30 flex flex-col bg-bg/97 backdrop-blur">
      <div className="flex items-center justify-between gap-4 border-b border-border py-3 pr-4 pl-8" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <h2 className="font-serif text-xl font-semibold">{tab === 'toc' ? 'Inhaltsverzeichnis' : 'Seitenübersicht'}</h2>
        <div className="flex items-center gap-3">
          {hasToc && (
            <SegmentedControl
              label="Ansicht der Übersicht"
              value={tab}
              options={[
                { value: 'pages', label: 'Seiten' },
                { value: 'toc', label: 'Kapitel' },
              ]}
              onChange={setTab}
            />
          )}
          <IconButton icon={X} label="Seitenübersicht schließen" onClick={onClose} />
        </div>
      </div>
      {tab === 'toc' && outline ? (
        <nav aria-label="Inhaltsverzeichnis" className="flex-1 overflow-y-auto px-4 py-4">
          <ul className="mx-auto max-w-3xl">
            {outline.map((entry, i) => (
              <li key={i}>
                <button
                  type="button"
                  disabled={entry.page === null}
                  onClick={() => entry.page !== null && onSelect(entry.page)}
                  aria-current={i === currentChapter ? 'location' : undefined}
                  className={`flex w-full items-baseline gap-4 rounded-xl py-3 pr-4 text-left transition-colors hover:bg-surface-2 disabled:opacity-40 ${
                    i === currentChapter ? 'bg-surface-2 font-medium' : ''
                  }`}
                  style={{ paddingLeft: 16 + entry.depth * 24 }}
                >
                  <span className={`min-w-0 flex-1 ${entry.depth === 0 ? 'text-text' : 'text-muted'}`}>{entry.title}</span>
                  <span className="shrink-0 text-sm text-muted tabular-nums">{entry.page ?? '–'}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <div ref={gridRef} className="flex-1 overflow-y-auto px-8 py-8">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] justify-items-center gap-x-4 gap-y-8">
            {pages.map((page) => (
              <Thumbnail key={page} doc={doc} page={page} aspect={aspect} active={activePages.includes(page)} onSelect={onSelect} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
