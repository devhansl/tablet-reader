import { closePdf, openPdfBlob, renderPageToBlob } from './pdfjs';

export const COVER_WIDTH = 480;

export interface PdfInfo {
  title: string;
  author: string;
  pageCount: number;
  pageAspect: number;
  cover: Blob;
}

function cleanMeta(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/** Reads metadata and renders the first page as cover. */
export async function extractPdfInfo(file: Blob): Promise<PdfInfo> {
  const doc = await openPdfBlob(file);
  try {
    const [meta, firstPage] = await Promise.all([doc.getMetadata().catch(() => null), doc.getPage(1)]);
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const viewport = firstPage.getViewport({ scale: 1 });
    const cover = await renderPageToBlob(doc, 1, COVER_WIDTH);
    return {
      title: cleanMeta(info.Title),
      author: cleanMeta(info.Author),
      pageCount: doc.numPages,
      pageAspect: viewport.width / viewport.height,
      cover,
    };
  } finally {
    await closePdf(doc);
  }
}

/** Renders an arbitrary page of a stored PDF as a new cover. */
export async function renderCoverFromPage(file: Blob, pageNumber: number): Promise<Blob> {
  const doc = await openPdfBlob(file);
  try {
    return await renderPageToBlob(doc, pageNumber, COVER_WIDTH);
  } finally {
    await closePdf(doc);
  }
}

/** Scales a user supplied image down to a cover-sized JPEG. */
export async function imageToCover(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, COVER_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas nicht verfügbar.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Bild konnte nicht verarbeitet werden.');
  return blob;
}
