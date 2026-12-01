import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { db } from '../db/db';

// The PWA virtual module only exists inside the Vite build pipeline.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, () => {}],
    offlineReady: [false, () => {}],
    updateServiceWorker: async () => {},
  }),
}));

// jsdom lacks object URLs.
URL.createObjectURL ??= () => 'blob:mock';
URL.revokeObjectURL ??= () => {};

afterEach(async () => {
  cleanup();
  localStorage.clear();
  await Promise.all(db.tables.map((table) => table.clear()));
});
