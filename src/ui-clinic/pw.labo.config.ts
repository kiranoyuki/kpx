import { defineConfig, devices } from '@playwright/test'
const uiUrl = `http://localhost:${process.env.UI ?? '5317'}`
export default defineConfig({
  testDir: './e2e', outputDir: process.env.OUT ?? '/tmp/claude-1000/s/678522889793/scratchpad/app/results', workers: 1, timeout: 60_000, reporter: [['list']],
  use: { baseURL: uiUrl, trace: 'retain-on-failure', storageState: { cookies: [], origins: [{ origin: uiUrl, localStorage: [{ name: 'kpx.language', value: 'en' }] }] } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
})
