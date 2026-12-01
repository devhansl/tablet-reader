import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { PagedView } from './PagedView';

const page = {
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 850 * scale }),
  render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
};
const doc = { numPages: 10, getPage: async () => page } as unknown as PDFDocumentProxy;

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
  Element.prototype.setPointerCapture ??= () => {};
});

function setup() {
  const props = { onPrev: vi.fn(), onNext: vi.fn(), onToggleUi: vi.fn(), onZoomChange: vi.fn() };
  render(<PagedView doc={doc} mode="single" pages={[3]} aspect={0.7} pageZoom={1} pageOffset={() => ({ x: 0, y: 0, auto: false, fit: false })} canPrev canNext {...props} />);
  const view = screen.getByTestId('paged-view');
  const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', id: number, x: number, y = 450) =>
    fireEvent[type](view, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', isPrimary: id === 1, button: 0 });
  return { props, pointer };
}

describe('PagedView gestures', () => {
  it('commits the pinch zoom when the fingers lift one after another', () => {
    const { props, pointer } = setup();
    props.onZoomChange.mockClear();
    pointer('pointerDown', 1, 600);
    pointer('pointerDown', 2, 800);
    pointer('pointerMove', 1, 400);
    pointer('pointerMove', 2, 1000);
    pointer('pointerUp', 2, 1000); // first finger lifts, the other one stays down
    expect(props.onZoomChange).toHaveBeenCalled();
    expect(props.onZoomChange.mock.calls.at(-1)![0]).toBeCloseTo(3, 1);
    pointer('pointerUp', 1, 400);
    expect(props.onNext).not.toHaveBeenCalled();
    expect(props.onPrev).not.toHaveBeenCalled();
  });

  it('turns pages with swipes and edge taps when not zoomed', () => {
    const { props, pointer } = setup();
    pointer('pointerDown', 1, 900);
    pointer('pointerMove', 1, 600);
    pointer('pointerUp', 1, 500);
    expect(props.onNext).toHaveBeenCalledTimes(1);

    pointer('pointerDown', 1, 50);
    pointer('pointerUp', 1, 50);
    expect(props.onPrev).toHaveBeenCalledTimes(1);
  });
});
