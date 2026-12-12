/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * TODO(auth): the id sent as `X-Acting-User` while the backend's stub auth is
   * in place. S0's mock-user switcher will own this; until then it defaults to
   * the seeded receptionist so the page works against the dev API.
   */
  readonly VITE_ACTING_USER?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

