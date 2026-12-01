import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { ScrollView } from './ScrollView';

const page = {
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
  render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
};
const doc = { numPages: 50, getPage: async () => page } as unknown as PDFDocumentProxy;

let viewportWidth = 1400;
const observers: Array<() => void> = [];

beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(private cb: () => void) {
      observers.push(cb);
    }
    observe() {
      this.cb();
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => viewportWidth });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 900 });
});

describe('ScrollView position', () => {
  it('starts at the initial page and keeps it when the width changes (rotation)', () => {
    viewportWidth = 1400;
    const onPageChange = vi.fn();
    render(
      <ScrollView doc={doc} pageCount={50} aspect={0.75} initialPage={20} pageZoom={1} pageOffset={() => ({ x: 0, y: 0, auto: false, fit: false })} onPageChange={onPageChange} onToggleUi={() => {}} onZoomChange={() => {}} />,
    );
    // Width 1400 -> page width 1100 (capped), height 1466.7, stride 1482.7.
    expect(onPageChange).toHaveBeenLastCalledWith(20, expect.any(Number));
    const scroller = screen.getByTestId('scroll-view');
    expect(scroller.scrollTop).toBeGreaterThan(19 * 1400);

    // Rotate to portrait: narrower pages, same reading position.
    viewportWidth = 900;
    act(() => observers.forEach((cb) => cb()));
    expect(onPageChange).toHaveBeenLastCalledWith(20, expect.any(Number));
    expect(scroller.scrollTop).toBeLessThan(19 * 1200);
  });
});
