import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  server: {
    // The extracted Warmachine Tactics assets are huge and locked by other
    // processes; watching them floods the dev server with EBUSY errors.
    watch: {
      ignored: ['**/Warmachine Tactics/**'],
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'HexMachine: Worlds',
        short_name: 'HexMachine',
        description: 'Warmachine MK4 hex campaign tracker',
        theme_color: '#1b1a18',
        background_color: '#1b1a18',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // The terrain tiles are large: cache each one the first time it is shown, so the map works
        // offline afterwards, instead of downloading every tile at install.
        // The 4,180 game-icons.net icons likewise: cached as they are shown (picker, flags).
        globIgnores: ['**/tiles/**', '**/game-icons/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/tiles/') && url.pathname.endsWith('.glb'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'hexton-tiles',
              expiration: { maxEntries: 400 },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/game-icons/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'game-icons',
              expiration: { maxEntries: 1000 },
            },
          },
        ],
      },
    }),
  ],
})
