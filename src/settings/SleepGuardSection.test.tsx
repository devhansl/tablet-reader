import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SleepGuardSection } from './SleepGuardSection';
import { loadSleepMinutes } from '../reader/sleepGuardPrefs';

beforeEach(() => localStorage.clear());

describe('Einschlafsicherung', () => {
  it('waiting time adjustable in 5-minute steps, down to off', async () => {
    const user = userEvent.setup();
    render(<SleepGuardSection />);
    expect(screen.getByTestId('sleep-minutes')).toHaveTextContent('10 Min.');
    await user.click(screen.getByRole('button', { name: 'Wartezeit verlängern' }));
    await user.click(screen.getByRole('button', { name: 'Wartezeit verlängern' }));
    expect(screen.getByTestId('sleep-minutes')).toHaveTextContent('20 Min.');
    expect(loadSleepMinutes()).toBe(20);
    expect(screen.getByText(/Nach 20 Minuten ohne Berührung/)).toBeInTheDocument();
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole('button', { name: 'Wartezeit verkürzen' }));
    expect(screen.getByTestId('sleep-minutes')).toHaveTextContent('aus');
    expect(screen.getByRole('button', { name: 'Wartezeit verkürzen' })).toBeDisabled();
    expect(loadSleepMinutes()).toBe(0);
  });
});
