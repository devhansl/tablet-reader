import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { getBookFile } from '../library/bookRepository';

export interface Size {
  width: number;
  height: number;
}

/** Observes an element's content-box size. */
export function useElementSize(ref: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize((prev) => (prev.width === el.clientWidth && prev.height === el.clientHeight ? prev : { width: el.clientWidth, height: el.clientHeight }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export type PdfState =
  | { status: 'loading' }
  | { status: 'ready'; doc: PDFDocumentProxy }
  | { status: 'error'; message: string };

/** Loads the stored PDF of a book and destroys it on unmount. */
export function usePdfDocument(bookId: string): PdfState {
  const [state, setState] = useState<PdfState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    let closeFn: ((d: PDFDocumentProxy) => Promise<void>) | null = null;
    setState({ status: 'loading' });

    (async () => {
      const blob = await getBookFile(bookId);
      if (!blob) throw new Error('Die PDF-Datei wurde nicht gefunden.');
      const { openPdfBlob, closePdf } = await import('../pdf/pdfjs');
      closeFn = closePdf;
      const loaded = await openPdfBlob(blob);
      if (cancelled) {
        void closePdf(loaded);
        return;
      }
      doc = loaded;
      setState({ status: 'ready', doc: loaded });
    })().catch((error: unknown) => {
      if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : 'PDF konnte nicht geöffnet werden.' });
    });

    return () => {
      cancelled = true;
      if (doc && closeFn) void closeFn(doc);
    };
  }, [bookId]);

  return state;
}

export function useFullscreen() {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [active, setActive] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);

  useEffect(() => {
    const onChange = () => setActive(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }, []);

  return { supported, active, toggle };
}

/** True while the element is within `rootMargin` of the viewport. */
export function useInView(ref: RefObject<Element | null>, rootMargin = '600px'): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? false), { rootMargin });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, rootMargin]);
  return inView;
}
