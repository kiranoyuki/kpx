/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `true` only in the staging image (`deploy/`): shows the mock-user switcher in a production build. */
  readonly VITE_KPX_MOCK_AUTH?: string
}
