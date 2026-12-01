export type ReaderMode = 'single' | 'double' | 'multi' | 'scroll';
export type PageTheme = 'original' | 'paper' | 'sepia' | 'dark';
export type FlipSpeed = 'fast' | 'normal' | 'slow';

export interface ReaderSettings {
  mode: ReaderMode;
  /** Double mode: show the first page alone, like a book cover. */
  coverSingle: boolean;
  /** Multi mode: pages shown per screen. */
  multiCount: 2 | 3 | 4 | 6;
  /** Colour treatment of the PDF pages. */
  pageTheme: PageTheme;
  /** Double pages: duration of the page-turn animation. */
  flipSpeed: FlipSpeed;
  /** Sepia strength, 0.05 (barely) … 1 (strong). */
  sepiaStrength: number;
  /** Night mode brightness, 0.5 … 1. */
  nightBrightness: number;
  /** "Auto-Frame": zoom each page so its content fills it (removes margins), centred. */
  pageFit: boolean;
  /** Hide the toolbars automatically when turning pages. */
  autoHideUi: boolean;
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

/** Detected content area of a page (cached result of the margin detection). */
export interface PageBox {
  bookId: string;
  page: number;
  /** Detection algorithm version; other versions are recomputed. */
  v: number;
  /** Fractions of the page (0..1), null for blank pages. */
  box: { left: number; top: number; right: number; bottom: number } | null;
}

/** Reading activity aggregated per book and local calendar day (YYYY-MM-DD). */
export interface ReadingDay {
  bookId: string;
  day: string;
  ms: number;
  /** Distinct pages viewed that day. */
  pages: number;
}
