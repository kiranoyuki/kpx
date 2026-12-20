/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The patient app (slice S17): its own dev server, the same API behind /api.
const apiTarget = process.env.KPX_API_URL ?? 'http://localhost:3000'
const port = Number(process.env.KPX_PATIENT_PORT ?? 5174)

export default defineConfig({
  plugins: [react()],
  server: {
    port,
    strictPort: true,
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    testTimeout: 20_000,
  },
})
