import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Stamped into the bundle so a device can say which build it runs (Settings shows it).
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  plugins: [react()],
  build: {
    // Old enough that a two-year-old iPhone still parses the bundle: newer syntax is lowered
    // by esbuild, and regex features WebKit gained later are deferred to runtime.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari15'],
  },
})
