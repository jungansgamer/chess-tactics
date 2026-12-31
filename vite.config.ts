import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    rolldownOptions: {
      output: {
        // Stockfish looks for its .wasm beside its script, under the same name, so these two get no hash. Outside
        // assets/, the offline cache knows their names do not tell versions apart.
        assetFileNames: ({ names }) => (names[0]?.startsWith('stockfish') ? 'engine/[name][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // On localhost, removes the offline cache an earlier build left behind: it would keep showing that build.
      selfDestroying: mode === 'live',
      manifest: {
        name: 'Chess Tactics',
        short_name: 'Tactics',
        description: 'Chess puzzles with spaced repetition',
        display: 'standalone',
        background_color: '#1c2321',
        theme_color: '#1c2321',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Includes Stockfish (.wasm), just under the 2 MiB allowed per file.
        globPatterns: ['**/*.{js,css,html,png,wasm}', 'puzzles/index.json', 'positions/*.json'],
        // Bands are kept for offline use, but a newer version wins when there is a connection.
        runtimeCaching: [
          {
            urlPattern: /\/puzzles\/\d+\.json$/,
            handler: 'NetworkFirst',
            options: { networkTimeoutSeconds: 5, cacheName: 'puzzles', cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
}));
