import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BRAND_MIGRATION_KEY, DEFAULT_THEME, THEME_STORAGE_KEY, getTheme, isThemeId, type ThemeId } from './themes';
import { ThemeContext } from './ThemeContext';

function readStoredTheme(): ThemeId {
  try {
    // The new standard theme is applied once to existing installs; later choices are kept.
    if (localStorage.getItem(BRAND_MIGRATION_KEY) !== '1') {
      localStorage.setItem(BRAND_MIGRATION_KEY, '1');
      localStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME);
      return DEFAULT_THEME;
    }
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(readStoredTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = getTheme(theme).background;
  }, [theme]);

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage unavailable (private mode) – theme still applies for this session.
    }
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
