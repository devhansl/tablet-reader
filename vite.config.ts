/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest: {
        name: 'Liesl',
        short_name: 'Liesl',
        description: 'So good you’ll finish twice. Lokaler, offlinefähiger PDF-Reader für Tablets.',
        lang: 'de',
        // Relative to the manifest, so the app works at / and under a sub-path (GitHub Pages).
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#151515',
        theme_color: '#151515',
        // PDFs can be sent to Liesl from other apps via the Android share menu (public/share-target.js).
        share_target: {
          action: './teilen',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'pdf', accept: ['application/pdf', '.pdf'] }] },
        },
      },
      workbox: {
        // App shell plus all pdf.js runtime assets (cmaps, fonts, wasm decoders, ICC profile),
        // so every PDF renders fully offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2,bcmap,pfb,ttf,wasm,icc}'],
        // The natural voice (~95 MB) is downloaded only on request, into its own cache.
        globIgnores: ['tts/**'],
        navigateFallback: 'index.html',
        // PDF.js worker is large; allow precaching it.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        importScripts: ['share-target.js'],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
