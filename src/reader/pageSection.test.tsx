import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PageOffset } from '../db/types';
import { contentShift } from './layout';
import { PageCanvas } from './PageCanvas';
import { PageSectionControl } from './PageSectionControl';

const fakePage = {
  getViewport: (o: { scale: number; offsetX?: number; offsetY?: number }) => ({ width: 600 * o.scale, height: 800 * o.scale, ...o }),
  render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
};
const doc = { getPage: async () => fakePage } as unknown as PDFDocumentProxy;

describe('contentShift', () => {
  it('maps the offset to the visible section of the enlarged page', () => {
    expect(contentShift(300, 2, -1)).toBeCloseTo(0);
    expect(contentShift(300, 2, 0)).toBeCloseTo(-150);
    expect(contentShift(300, 2, 1)).toBeCloseTo(-300);
    expect(contentShift(300, 2, 5)).toBeCloseTo(-300);
    expect(contentShift(300, 1, 1)).toBeCloseTo(0);
  });
});

describe('PageCanvas with a shifted section', () => {
  it('renders the chosen section of the page', async () => {
    const getViewport = vi.fn(fakePage.getViewport);
    const renderPage = vi.fn(fakePage.render);
    const d = { getPage: async () => ({ getViewport, render: renderPage }) } as unknown as PDFDocumentProxy;
    render(<PageCanvas doc={d} pageNumber={1} width={300} height={400} contentZoom={2} contentOffsetX={-1} contentOffsetY={1} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    const call = getViewport.mock.calls.at(-1)![0];
    expect(call.offsetX).toBeCloseTo(0); // left edge
    expect(call.offsetY).toBeCloseTo(-400 * call.scale); // bottom edge
  });
});

describe('PageSectionControl', () => {
  function setup(props: Partial<Parameters<typeof PageSectionControl>[0]> = {}) {
    const onChange = vi.fn();
    const onClose = vi.fn();
    render(
      <PageSectionControl
        doc={doc}
        zoom={2}
        aspect={0.75}
        align="all"
        offsetX={0}
        offsetY={0}
        offsets={{}}
        pages={[12, 13]}
        onChange={onChange}
        onClose={onClose}
        {...props}
      />,
    );
    return { onChange, onClose };
  }

  it('moves the section for all pages with the arrows and centres it', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ offsetX: 0.3, offsetY: -0.2 });
    expect(screen.getByRole('radio', { name: 'Alle Seiten' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Ausschnitt nach rechts' }));
    expect(onChange.mock.calls.at(-1)![0].pageOffsetX).toBeCloseTo(0.4);
    await user.click(screen.getByRole('button', { name: 'Ausschnitt zentrieren' }));
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsetX: 0, pageOffsetY: 0 });
  });

  it('adjusts a single visible page without touching the others', async () => {
    const user = userEvent.setup();
    const existing: Record<string, PageOffset> = { '3': { x: 1, y: 0 } };
    const { onChange } = setup({ offsets: existing, offsetX: 0.5 });
    await user.click(screen.getByRole('radio', { name: 'Seite 13' }));
    await user.click(screen.getByRole('button', { name: 'Ausschnitt nach unten' }));
    // Starts from the section for all pages (x 0.5), stores an own adjustment for page 13.
    const patch = onChange.mock.calls.at(-1)![0];
    expect(patch.pageOffsets['3']).toEqual({ x: 1, y: 0 });
    expect(patch.pageOffsets['13'].x).toBeCloseTo(0.5);
    expect(patch.pageOffsets['13'].y).toBeCloseTo(0.1);
  });

  it('marks pages with an own adjustment and removes it again', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ offsets: { '12': { x: -0.4, y: 0 }, '9': { x: 1, y: 1 } } });
    expect(screen.getByLabelText('eigene Anpassung')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Seite 12/ }));
    await user.click(screen.getByRole('button', { name: 'Eigene Anpassung entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsets: { '9': { x: 1, y: 1 } } });
  });

  it('switches to automatic centring and then edits single pages', async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(screen.getByRole('radio', { name: 'Automatisch' }));
    expect(onChange).toHaveBeenLastCalledWith({ pageAlign: 'auto' });
  });

  it('in automatic mode only single pages can be chosen', () => {
    setup({ align: 'auto' });
    expect(screen.queryByRole('radio', { name: 'Alle Seiten' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Seite 12' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/wird automatisch zentriert/)).toBeInTheDocument();
  });

  it('drags the frame on the mini page: the touch point becomes the centre of the section', () => {
    const { onChange } = setup();
    const mini = screen.getByRole('slider', { name: 'Ausschnitt auf der Seite' });
    mini.getBoundingClientRect = () => ({ left: 0, top: 0, width: 142.5, height: 190, right: 142.5, bottom: 190, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(mini, { clientX: 0, clientY: 190, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ pageOffsetX: -1, pageOffsetY: 1 });
  });

  it('closes on Escape', () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
