export type ReaderMode = 'single' | 'double' | 'multi' | 'scroll' | 'book';
export type PageTheme = 'original' | 'sepia' | 'dark';
export type FlipSpeed = 'fast' | 'normal' | 'slow';
/** 'all': one section for every page; 'auto': each page's content is centred automatically. */
export type PageAlign = 'all' | 'auto';

export interface PageOffset {
  x: number;
  y: number;
}

export interface ReaderSettings {
  mode: ReaderMode;
  /** Double mode: show the first page alone, like a book cover. */
  coverSingle: boolean;
  /** Multi mode: pages shown per screen. */
  multiCount: 3 | 4 | 6;
  /** Colour treatment of the PDF pages. */
  pageTheme: PageTheme;
  /** Book mode: duration of the page-turn animation. */
  flipSpeed: FlipSpeed;
  /** Hide the toolbars automatically when turning pages. */
  autoHideUi: boolean;
  /** Page zoom for the whole document (1 = fit); crops wide margins in every mode. */
  pageZoom: number;
  /**
   * Position of the zoomed page section, the same for every page of the document:
   * -1 = left/top edge, 0 = centre, 1 = right/bottom edge.
   */
  pageOffsetX: number;
  pageOffsetY: number;
  /** How sections are chosen when no page-specific adjustment exists. */
  pageAlign: PageAlign;
  /** Individual adjustments for single pages (key: page number); they win over everything else. */
  pageOffsets: Record<string, PageOffset>;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  fileName: string;
  fileSize: number;
  /** Content fingerprint used for duplicate detection. */
  hash: string;
  pageCount: number;
  /** width / height of the first page. */
  pageAspect: number;
  addedAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
  /** 1-based first visible page. */
  currentPage: number;
  /** 0..1, based on the last visible page. */
  progress: number;
  /** Incremented whenever the cover changes (cache busting). */
  coverVersion: number;
  favorite: boolean;
  collectionIds: string[];
  /** Total active reading time in milliseconds. */
  readingTimeMs: number;
  /** Partial: stored settings may predate newer options (merged with defaults). */
  reader?: Partial<ReaderSettings>;
}

export interface BookFile {
  bookId: string;
  blob: Blob;
}

export interface BookCover {
  bookId: string;
  blob: Blob;
  /** true if the user picked the cover, false if generated from the PDF. */
  custom: boolean;
}

export interface Bookmark {
  id: string;
  bookId: string;
  page: number;
  title: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  createdAt: number;
}

/** Reading activity aggregated per book and local calendar day (YYYY-MM-DD). */
export interface ReadingDay {
  bookId: string;
  day: string;
  ms: number;
  /** Distinct pages viewed that day. */
  pages: number;
}
