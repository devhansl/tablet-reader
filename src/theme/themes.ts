export type ThemeId = 'hard' | 'light' | 'dark' | 'paper' | 'minimal' | 'oled';

export interface ThemeDefinition {
  id: ThemeId;
  label: string;
  description: string;
  /** Used for <meta name="theme-color"> and the preview swatch. */
  background: string;
  surface: string;
  text: string;
  accent: string;
}

export const THEMES: readonly ThemeDefinition[] = [
  { id: 'hard', label: 'Read Me Hard', description: 'Tiefes Schwarz, gelbgrüner Akzent', background: '#151515', surface: '#1c1c1c', text: '#ecece6', accent: '#d8f04b' },
  { id: 'light', label: 'Modern Light', description: 'Klar und hell', background: '#f6f6f4', surface: '#ffffff', text: '#18181b', accent: '#3354e0' },
  { id: 'dark', label: 'Modern Dark', description: 'Ruhig und kontrastreich', background: '#16171a', surface: '#1f2024', text: '#ececee', accent: '#8aa2ff' },
  { id: 'paper', label: 'Warm Paper', description: 'Warmes Papiergefühl', background: '#f1e8d6', surface: '#f9f3e5', text: '#3a2e21', accent: '#a5612a' },
  { id: 'minimal', label: 'Minimalist', description: 'Reduziert auf das Wesentliche', background: '#ffffff', surface: '#ffffff', text: '#0a0a0a', accent: '#0a0a0a' },
  { id: 'oled', label: 'OLED Black', description: 'Echtes Schwarz für AMOLED', background: '#000000', surface: '#0b0b0b', text: '#e4e4e4', accent: '#c8c8c8' },
];

export const DEFAULT_THEME: ThemeId = 'hard';
/** Set once the Read Me Hard theme has been introduced (switches existing installs over once). */
export const BRAND_MIGRATION_KEY = 'folio.brand';
export const THEME_STORAGE_KEY = 'folio.theme';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((t) => t.id === value);
}

export function getTheme(id: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}
