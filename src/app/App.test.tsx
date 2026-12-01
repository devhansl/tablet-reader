import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../theme/ThemeProvider';
import { THEME_STORAGE_KEY } from '../theme/themes';
import { routes } from './routes';

function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return router;
}

describe('Navigation', () => {
  it('renders the library by default', () => {
    renderApp();
    expect(screen.getByRole('heading', { level: 1, name: 'Bibliothek' })).toBeInTheDocument();
  });

  it('navigates between all sections via the nav rail', async () => {
    const user = userEvent.setup();
    const router = renderApp();
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });

    for (const [label, path] of [
      ['Lesezeichen', '/lesezeichen'],
      ['Statistik', '/statistik'],
      ['Einstellungen', '/einstellungen'],
      ['Bibliothek', '/'],
    ] as const) {
      await user.click(within(nav).getByRole('link', { name: label }));
      expect(router.state.location.pathname).toBe(path);
      expect(screen.getByRole('heading', { level: 1, name: label })).toBeInTheDocument();
    }
  });

  it('redirects unknown routes to the library', () => {
    const router = renderApp('/unbekannt');
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('Theme', () => {
  it('applies and persists the selected theme', async () => {
    const user = userEvent.setup();
    renderApp('/einstellungen');

    await user.click(screen.getByRole('radio', { name: /Warm Paper/ }));
    expect(document.documentElement.dataset.theme).toBe('paper');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('paper');
    expect(screen.getByRole('radio', { name: /Warm Paper/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('restores the stored theme on start', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'oled');
    renderApp('/einstellungen');
    expect(document.documentElement.dataset.theme).toBe('oled');
    expect(screen.getByRole('radio', { name: /OLED Black/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('ignores invalid stored values', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    renderApp();
    expect(document.documentElement.dataset.theme).toBe('liesl');
  });
});
