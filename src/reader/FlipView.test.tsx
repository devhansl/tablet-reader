import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { FlipView, type FlipHandle } from './FlipView';

const flips = vi.hoisted(() => ({ list: [] as Array<{ emit: (event: string, data: unknown) => void; index: number; densities: string[] }> }));
vi.mock('page-flip', () => ({
  PageFlip: class {
    index: number;
    densities: string[] = [];
    handlers = new Map<string, (e: { data: unknown }) => void>();
    constructor(_el: HTMLElement, settings: { startPage: number }) {
      this.index = settings.startPage;
      flips.list.push(this);
    }
    emit(event: string, data: unknown) {
      this.handlers.get(event)?.({ data });
    }
    on(event: string, cb: (e: { data: unknown }) => void) {
      this.handlers.set(event, cb);
      return this;
    }
    loadFromHTML() {}
    destroy() {}
    getPage(i: number) {
      return { setDensity: (d: string) => this.densities.push(`${i}:${d}`) };
    }
    getFlipController() {
      return { flip() {}, flipNext() {}, flipPrev() {} };
    }
    getState() {
      return 'read';
    }
    getCurrentPageIndex() {
      return this.index;
    }
    getBoundsRect() {
      return { left: 100, top: 20, width: 1200, height: 860, pageWidth: 600 };
    }
    flipNext() {}
    flipPrev() {}
    flip() {}
    turnToPage() {}
  },
}));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    constructor(private cb: () => void) {}
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1400 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 900 });
});

const doc = {
  getPage: async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 850 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
  }),
} as unknown as PDFDocumentProxy;

function setup() {
  const ref = createRef<FlipHandle>();
  render(
    <FlipView ref={ref} doc={doc} pageCount={10} aspect={0.7} initialPage={1} coverSingle pageFit={false} flipTime={750} onPageChange={() => {}} onToggleUi={() => {}} />,
  );
  const stage = screen.getByTestId('flip-stage');
  return { ref, stage, flip: flips.list.at(-1)! };
}

describe('FlipView title page', () => {
  it('turns the title page like paper (soft), not as a stiff board', () => {
    const { flip } = setup();
    expect(flip.densities).toEqual(['0:soft', '9:soft']);
  });

  it('moves the book to the middle while the title page opens, over the whole turn', () => {
    const { ref, stage, flip } = setup();
    expect(stage.style.transform).toMatch(/translateX\(-\d/); // closed: title page centred
    expect(stage.style.transitionDuration).toBe('300ms');

    act(() => ref.current!.next());
    act(() => flip.emit('changeState', 'flipping'));
    // Already while turning: heading for the open spread, as long as the turn takes.
    expect(stage.style.transform).toBe('translateX(0px)');
    expect(stage.style.transitionDuration).toBe('750ms');

    act(() => {
      flip.index = 1;
      flip.emit('flip', 1);
      flip.emit('changeState', 'read');
    });
    expect(stage.style.transform).toBe('translateX(0px)'); // no jump at the end
  });

  it('moves back if the turn is cancelled', () => {
    const { stage, flip } = setup();
    const closed = stage.style.transform;
    act(() => {
      stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 900, clientY: 400, isPrimary: true }));
    });
    act(() => flip.emit('changeState', 'flipping'));
    expect(stage.style.transform).toBe('translateX(0px)');
    act(() => flip.emit('changeState', 'read')); // released without turning
    expect(stage.style.transform).toBe(closed);
  });
});
