/**
 * The explicitly enabled patient-auth stub. The chosen id is persisted like the
 * clinic acting user, but patient choices themselves always come from the API.
 */

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'kpx.patient.actingUser'
const listeners = new Set<() => void>()

function storedPatientId(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
  } catch {
    // A locked-down browser still gets a working, page-lifetime mock session.
    return null
  }
}

let current = storedPatientId()

function emit(): void {
  for (const listener of listeners) listener()
}

export function getActingPatientId(): string | null {
  return current
}

export function signInPatient(id: string): void {
  current = id
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, id)
  } catch {
    // Losing persistence does not lose the session for this page.
  }
  emit()
}

export function signOutPatient(): void {
  current = null
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // The in-memory session is still signed out when storage is unavailable.
  }
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useActingPatientId(): string | null {
  return useSyncExternalStore(subscribe, getActingPatientId, getActingPatientId)
}

/** Real deployments do not offer patient impersonation unless explicitly staged. */
export const MOCK_AUTH_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_KPX_MOCK_AUTH === 'true'
