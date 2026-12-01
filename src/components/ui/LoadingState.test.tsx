import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { LoadingState } from './LoadingState';

describe('LoadingState', () => {
  afterEach(() => vi.useRealTimers());

  it('appears only after a short delay, so fast loads do not flicker', () => {
    vi.useFakeTimers();
    render(<LoadingState label="Bibliothek wird geladen …" />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole('status')).toHaveTextContent('Bibliothek wird geladen …');
  });
});
