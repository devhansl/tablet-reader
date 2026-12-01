import { GlobalWorkerOptions, PDFDataRangeTransport, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

const ASSET_BASE = `${import.meta.env.BASE_URL}pdfjs/`;

/**
 * Files up to this size are read from IndexedDB in ONE request and handed to pdf.js.
 * Reads of stored blobs share Chrome's IndexedDB queue with all other queries: many
 * small range reads (on slow tablet storage) delayed the library for seconds to minutes
 * after closing a book. Only very large files are read on demand, in big chunks.
 */
export const RANGE_THRESHOLD = 256 * 1024 * 1024;
const RANGE_CHUNK_SIZE = 1024 * 1024;

export type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

/** All auxiliary data (cmaps, fonts, wasm) is served locally from /pdfjs – never from the network. */
const COMMON_OPTIONS = {
  cMapUrl: `${ASSET_BASE}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${ASSET_BASE}standard_fonts/`,
  wasmUrl: `${ASSET_BASE}wasm/`,
  iccUrl: `${ASSET_BASE}iccs/`,
  enableXfa: false,
};

/** Opens a PDF that is already in memory. */
export function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  return getDocument({ ...COMMON_OPTIONS, data: new Uint8Array(data) }).promise;
}

/** Serves byte ranges of a stored Blob to pdf.js, so only the parts needed are read. */
class BlobRangeTransport extends PDFDataRangeTransport {
  readonly failed: Promise<never>;
  private fail!: (error: unknown) => void;

  constructor(private readonly blob: Blob) {
    super(blob.size, null);
    this.failed = new Promise<never>((_, reject) => {
      this.fail = reject;
    });
    // Avoid unhandled rejections when nobody races against it any more.
    this.failed.catch(() => {});
  }

  private aborted = false;

  override requestDataRange(begin: number, end: number): void {
    // After the document is closed, queued reads must not keep IndexedDB busy.
    if (this.aborted) return;
    this.blob
      .slice(begin, end)
      .arrayBuffer()
      .then((buffer) => {
        if (!this.aborted) this.onDataRange(begin, new Uint8Array(buffer));
      })
      .catch((error: unknown) => this.fail(error));
  }

  override abort(): void {
    this.aborted = true;
    super.abort();
  }
}

/**
 * Opens a stored PDF. Large files use range requests against the Blob: the
 * first page shows without reading the whole file and memory stays low.
 */
export async function openPdfBlob(blob: Blob): Promise<PDFDocumentProxy> {
  if (blob.size <= RANGE_THRESHOLD) return openPdf(await blob.arrayBuffer());
  const transport = new BlobRangeTransport(blob);
  const task = getDocument({ ...COMMON_OPTIONS, range: transport, rangeChunkSize: RANGE_CHUNK_SIZE, disableAutoFetch: true, disableStream: true });
  try {
    return await Promise.race([task.promise, transport.failed]);
  } catch (error) {
    void task.destroy();
    throw error;
  }
}

/** Releases the document and its worker resources. */
export function closePdf(doc: PDFDocumentProxy): Promise<void> {
  return doc.loadingTask.destroy();
}

/** Renders one page into a JPEG blob of the given CSS width. */
export async function renderPageToBlob(
  doc: PDFDocumentProxy,
  pageNumber: number,
  width: number,
  quality = 0.85,
): Promise<Blob> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas nicht verfügbar.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('Cover konnte nicht erzeugt werden.');
  return blob;
}
