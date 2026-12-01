// Minimal typings for the parts of `page-flip` (StPageFlip) used by the book mode.
declare module 'page-flip' {
  export interface FlipSetting {
    startPage: number;
    size: 'fixed' | 'stretch';
    width: number;
    height: number;
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    drawShadow: boolean;
    flippingTime: number;
    usePortrait: boolean;
    startZIndex: number;
    autoSize: boolean;
    maxShadowOpacity: number;
    showCover: boolean;
    mobileScrollSupport: boolean;
    clickEventForward: boolean;
    useMouseEvents: boolean;
    swipeDistance: number;
    showPageCorners: boolean;
    disableFlipByClick: boolean;
  }

  export interface PageRect {
    left: number;
    top: number;
    width: number;
    height: number;
    pageWidth: number;
  }

  export type FlippingState = 'user_fold' | 'fold_corner' | 'flipping' | 'read';
  export type Orientation = 'portrait' | 'landscape';

  export interface WidgetEvent<T> {
    data: T;
    object: PageFlip;
  }

  export type FlipCorner = 'top' | 'bottom';

  export interface FlipController {
    flip(globalPos: { x: number; y: number }): void;
    flipNext(corner: FlipCorner): void;
    flipPrev(corner: FlipCorner): void;
  }

  export class PageFlip {
    constructor(element: HTMLElement, settings: Partial<FlipSetting>);
    loadFromHTML(items: HTMLElement[]): void;
    destroy(): void;
    update(): void;
    turnToPage(page: number): void;
    flip(page: number, corner?: 'top' | 'bottom'): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): Orientation;
    getBoundsRect(): PageRect;
    getState(): FlippingState;
    getFlipController(): FlipController;
    getPage(index: number): { setDensity(density: 'soft' | 'hard'): void };
    on(event: 'flip', cb: (e: WidgetEvent<number>) => void): PageFlip;
    on(event: 'init' | 'update', cb: (e: WidgetEvent<{ page: number; mode: Orientation }>) => void): PageFlip;
    on(event: 'changeOrientation', cb: (e: WidgetEvent<Orientation>) => void): PageFlip;
    on(event: 'changeState', cb: (e: WidgetEvent<FlippingState>) => void): PageFlip;
  }
}
