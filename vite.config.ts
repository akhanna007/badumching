import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Stamped into the bundle so a device can say which build it runs (Settings shows it).
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    // Installable, and works offline: the build is precached, fonts and covers are cached as they load,
    // and a new build is offered as a reload from the app rather than swapped in mid-session.
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'badumching',
        short_name: 'badumching',
        description: 'A weekly planner with pages, boards, journals, timelines and a social calendar.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // The splash behind the dark icon is the dark paper; the theme colour follows the app's own once it runs.
        background_color: '#141311',
        theme_color: '#f5f3ee',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,txt,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-stylesheets' },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/images\.unsplash\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'covers',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    // Old enough that a two-year-old iPhone still parses the bundle: newer syntax is lowered
    // by esbuild, and regex features WebKit gained later are deferred to runtime.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari15'],
  },
})
