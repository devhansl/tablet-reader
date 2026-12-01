import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { contentShift } from './layout';
import { PageCanvas } from './PageCanvas';
import { PageSectionControl } from './PageSectionControl';

describe('contentShift', () => {
  it('maps the offset to the visible section of the enlarged page', () => {
    // Page box 300 px, zoom 2 -> content 600 px, 300 px hidden.
    expect(contentShift(300, 2, -1)).toBeCloseTo(0); // left edge visible
    expect(contentShift(300, 2, 0)).toBeCloseTo(-150); // centred
    expect(contentShift(300, 2, 1)).toBeCloseTo(-300); // right edge visible
    expect(contentShift(300, 2, 5)).toBeCloseTo(-300); // clamped
    expect(contentShift(300, 1, 1)).toBeCloseTo(0); // nothing to move at 100 %
  });
});

describe('PageCanvas with a shifted section', () => {
  it('renders the chosen section of every page', async () => {
    const getViewport = vi.fn((o: { scale: number; offsetX?: number; offsetY?: number }) => ({ width: 600 * o.scale, height: 800 * o.scale, ...o }));
    const renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => {} }));
    const doc = { getPage: async () => ({ getViewport, render: renderPage }) } as unknown as PDFDocumentProxy;
    render(<PageCanvas doc={doc} pageNumber={1} width={300} height={400} contentZoom={2} contentOffsetX={-1} contentOffsetY={1} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    const call = getViewport.mock.calls.at(-1)![0];
    const pixelScale = call.scale / 1; // fit scale 0.5 * zoom 2 = 1
    expect(call.offsetX).toBeCloseTo(0); // left edge
    expect(call.offsetY).toBeCloseTo(-400 * pixelScale); // bottom edge: (800 - 400)
  });
});

describe('PageSectionControl', () => {
  function setup(props: Partial<Parameters<typeof PageSectionControl>[0]> = {}) {
    const onChange = vi.fn();
    const onClose = vi.fn();
    render(<PageSectionControl zoom={2} offsetX={0} offsetY={0} aspect={0.75} onChange={onChange} onClose={onClose} {...props} />);
    return { onChange, onClose };
  }

  it('moves the section with the arrow buttons and centres it again', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ offsetX: 0.3, offsetY: -0.2 });
    await user.click(screen.getByRole('button', { name: 'Ausschnitt nach rechts' }));
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsetX: 0.4, pageOffsetY: -0.2 });
    await user.click(screen.getByRole('button', { name: 'Ausschnitt nach oben' }));
    expect(onChange.mock.calls.at(-1)![0].pageOffsetY).toBeCloseTo(-0.3);
    await user.click(screen.getByRole('button', { name: 'Ausschnitt zentrieren' }));
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsetX: 0, pageOffsetY: 0 });
  });

  it('disables arrows at the edges', () => {
    setup({ offsetX: 1, offsetY: -1 });
    expect(screen.getByRole('button', { name: 'Ausschnitt nach rechts' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ausschnitt nach oben' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ausschnitt nach links' })).toBeEnabled();
  });

  it('drags the frame on the mini page: the touch point becomes the centre of the section', () => {
    const { onChange } = setup();
    const mini = screen.getByRole('slider', { name: 'Ausschnitt auf der Seite' });
    // Mini page 142.5 x 190 (aspect 0.75), frame half as large at zoom 2.
    mini.getBoundingClientRect = () => ({ left: 0, top: 0, width: 142.5, height: 190, right: 142.5, bottom: 190, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(mini, { clientX: 0, clientY: 190, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsetX: -1, pageOffsetY: 1 }); // bottom-left corner
    fireEvent.pointerMove(mini, { clientX: 71.25, clientY: 95, pointerId: 1 });
    const last = onChange.mock.calls.at(-1)![0];
    expect(last.pageOffsetX).toBeCloseTo(0);
    expect(last.pageOffsetY).toBeCloseTo(0);
  });

  it('closes on Escape', () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
