import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { Button } from '../components/ui/Button';
import { SidePanel } from './ReaderPanels';
import { MAX_HITS, searchDocument, type SearchHit } from './docNavigation';

interface SearchPanelProps {
  doc: PDFDocumentProxy;
  /** Last search, kept while the reader is open. */
  initialQuery: string;
  onQueryChange: (query: string) => void;
  onOpen: (page: number) => void;
  onClose: () => void;
}

interface SearchState {
  query: string;
  searchedPages: number;
  hits: SearchHit[];
  textFound: boolean;
  done: boolean;
}

/** Full-text search over the PDF's text layer, page by page. */
export function SearchPanel({ doc, initialQuery, onQueryChange, onOpen, onClose }: SearchPanelProps) {
  const [input, setInput] = useState(initialQuery);
  const [state, setState] = useState<SearchState | null>(null);
  const controller = useRef<AbortController | null>(null);

  const run = (query: string) => {
    controller.current?.abort();
    const trimmed = query.trim();
    onQueryChange(trimmed);
    if (!trimmed) {
      setState(null);
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState({ query: trimmed, searchedPages: 0, hits: [], textFound: false, done: false });
    void searchDocument(
      doc,
      trimmed,
      (page, hits, textFound) => !abort.signal.aborted && setState({ query: trimmed, searchedPages: page, hits, textFound, done: false }),
      abort.signal,
    ).then(() => {
      if (!abort.signal.aborted) setState((s) => (s ? { ...s, done: true } : s));
    });
  };

  // Re-run the previous search when the panel is opened again.
  useEffect(() => {
    if (initialQuery) run(initialQuery);
    return () => controller.current?.abort();
    // Only on open.
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(input);
  };

  const total = doc.numPages;
  return (
    <SidePanel title="Suche" onClose={onClose}>
      <form onSubmit={submit} className="flex gap-2 border-b border-border p-4">
        <input
          type="search"
          autoFocus
          aria-label="Im Buch suchen"
          placeholder="Wort oder Satzteil"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-bg px-4 text-base outline-none focus:border-accent"
        />
        <Button type="submit" variant="primary" icon={Search} disabled={!input.trim()}>
          Suchen
        </Button>
      </form>

      {state && (
        <div role="status" className="flex items-center gap-2 px-6 pt-4 text-sm text-muted">
          {!state.done && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {state.done
            ? state.hits.length === 0
              ? state.textFound
                ? `Keine Treffer für „${state.query}“.`
                : 'Dieses PDF enthält keinen durchsuchbaren Text (z. B. ein reiner Scan).'
              : `${state.hits.length >= MAX_HITS ? `Mehr als ${MAX_HITS}` : state.hits.length} ${state.hits.length === 1 ? 'Treffer' : 'Treffer'}`
            : `Durchsuche Seite ${state.searchedPages} von ${total} …`}
        </div>
      )}

      {state && state.hits.length > 0 && (
        <ul className="divide-y divide-border pt-2">
          {state.hits.map((hit, i) => (
            <li key={i}>
              <button type="button" onClick={() => onOpen(hit.page)} className="flex w-full gap-4 px-6 py-3 text-left hover:bg-surface-2">
                <span className="w-12 shrink-0 text-sm text-muted tabular-nums">S. {hit.page}</span>
                <span className="min-w-0 text-sm leading-relaxed">
                  {hit.snippet.slice(0, hit.start)}
                  <mark className="rounded bg-accent/25 px-0.5 text-text">{hit.snippet.slice(hit.start, hit.end)}</mark>
                  {hit.snippet.slice(hit.end)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}
