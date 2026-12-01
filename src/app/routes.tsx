import { Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { BookmarksPage } from '../pages/BookmarksPage';
import { StatsPage } from '../pages/StatsPage';
import { LibraryPage } from '../pages/LibraryPage';
import { SettingsPage } from '../pages/SettingsPage';

export const routes: RouteObject[] = [
  // The reader is full-screen (no navigation rail) and loaded on demand with pdf.js.
  {
    path: 'lesen/:bookId',
    lazy: () => import('../reader/ReaderPage'),
    // Shown while the reader chunk loads on a direct visit (e.g. a deep link).
    hydrateFallbackElement: <div className="h-full bg-bg" />,
  },
  {
    element: <AppShell />,
    children: [
      { index: true, element: <LibraryPage /> },
      { path: 'lesezeichen', element: <BookmarksPage /> },
      { path: 'statistik', element: <StatsPage /> },
      { path: 'einstellungen', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
