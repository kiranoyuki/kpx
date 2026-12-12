/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In docker compose the API is another service, not localhost; the default
// keeps `npm run dev` on the host working unchanged.
const apiTarget = process.env.KPX_API_URL ?? 'http://localhost:3000'
// Playwright raises this when it starts its own dev server, so two checkouts
// can run the smoke suite at once.
const uiPort = Number(process.env.KPX_UI_PORT ?? 5173)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: uiPort,
    strictPort: true,
    proxy: {
      // API serves routes already prefixed with /api — no rewrite.
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    // AntD's first render in jsdom is slower than the 5s default.
    testTimeout: 20_000,
    // Playwright's specs are Node, not jsdom, and must not be collected twice.
    exclude: ['e2e/**', 'node_modules/**'],
  },
})
