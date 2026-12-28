/// <reference types="node" />
import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const uiDir = fileURLToPath(new URL('.', import.meta.url))
const apiDir = fileURLToPath(new URL('../api', import.meta.url))
const patientDir = fileURLToPath(new URL('../ui-patient', import.meta.url))

// Defaults match `npm run dev`. The overrides exist so two checkouts can run
// their smoke tests at once without one binding the other's port.
const uiPort = Number(process.env.KPX_UI_PORT ?? 5173)
const apiPort = Number(process.env.KPX_API_PORT ?? 3000)
// The patient app (slice S17), for the spec that crosses both apps.
const patientPort = Number(process.env.KPX_PATIENT_PORT ?? 5174)
const uiUrl = `http://localhost:${String(uiPort)}`
const apiUrl = `http://localhost:${String(apiPort)}`

/**
 * Starts the API and the clinic app, and the patient app for the one spec
 * that crosses both apps (slice S17). Starts **both** core dev servers (`checklist.md` step 12), because the smoke test
 * asserts the health widget is green — a UI-only server would prove the page
 * renders and nothing about the toolchain.
 *
 * Nothing is reused, even locally: a leftover `npm run dev` in another checkout
 * serves *that* checkout's code, which turns a failing suite green.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: false,
  // One browser at a time: the appointment spec's AntD selects are slow enough
  // that two workers push the 30s test timeout over the edge on CI.
  workers: 1,
  // The appointment spec needs more than the default 30s on CI: its AntD
  // selects and the day-sheet reload push it past the edge on slower runners.
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // `list` locally; CI also writes the HTML report the workflow uploads when a
  // run fails.
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  use: {
    baseURL: uiUrl,
    trace: 'retain-on-failure',
    // The app opens in Vietnamese; the specs read the English wording unless they say otherwise.
    storageState: { cookies: [], origins: [{ origin: uiUrl, localStorage: [{ name: 'kpx.language', value: 'en' }] }] },
  },
  projects: [
    {
      name: 'chromium',
      // The full Chromium build, not the headless shell: the shell is a second
      // download and, on distros that ship the NSS libraries only as a runtime
      // package, the one that is more likely to be missing a dependency.
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: [
    {
      command: 'npm run dev',
      cwd: apiDir,
      env: { PORT: String(apiPort) },
      url: `${apiUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npm run dev',
      cwd: uiDir,
      env: { KPX_UI_PORT: String(uiPort), KPX_API_URL: apiUrl, VITE_PATIENT_PORT: String(patientPort) },
      url: uiUrl,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npm run dev',
      cwd: patientDir,
      env: { KPX_PATIENT_PORT: String(patientPort), KPX_API_URL: apiUrl },
      url: `http://localhost:${String(patientPort)}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
