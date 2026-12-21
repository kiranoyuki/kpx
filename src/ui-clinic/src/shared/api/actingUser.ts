/**
 * The dev-only mock user (`decisions.md`, 2026-09-05).
 *
 * Until real authentication lands, the clinic app signs in by choosing one of
 * the seed's staff rows and sending it as `X-Acting-User`. The API verifies the
 * id against `v_portal_access` exactly as it will for a real session, so this
 * exercises the real guard — including its refusals.
 *
 * Only staff who reach the staff portal are listed. The seed's OnLeave doctor,
 * Departed doctor and provisional bookers are deliberately absent: choosing one
 * should fail, and it should not be offered as a normal choice.
 *
 * Hard-coding seed rows is the point of a mock, and this file is only rendered
 * when `import.meta.env.DEV` is true. Real people arrive with Phase J.
 */

import { useSyncExternalStore } from 'react'

export type StaffRole = 'Manager' | 'Doctor' | 'Receptionist' | 'Assistant' | 'Accountant'

export interface SeedStaffMember {
  id: string
  name: string
  role: StaffRole
}

/** The seed's staff-portal people, in `0109_people_access_seed.sql` order. */
export const SEED_STAFF: readonly SeedStaffMember[] = [
  { id: 'u-mgr01', name: 'Nguyễn Thị Hương', role: 'Manager' },
  { id: 'u-doc01', name: 'Trần Văn Minh', role: 'Doctor' },
  { id: 'u-rec01', name: 'Phạm Thu Hà', role: 'Receptionist' },
  { id: 'u-doc04', name: 'Lâm Thị Quỳnh', role: 'Doctor' },
  { id: 'u-ast01', name: 'Đỗ Văn Nam', role: 'Assistant' },
  { id: 'u-acc01', name: 'Vũ Thị Lan', role: 'Accountant' },
]

const STORAGE_KEY = 'kpx.actingUser'
const DEFAULT_USER = SEED_STAFF[0] as SeedStaffMember

function findUser(id: string | null): SeedStaffMember | undefined {
  return SEED_STAFF.find((user) => user.id === id)
}

function storedUserId(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
  } catch {
    // Storage can be unavailable (private mode, a locked-down webview). The
    // switcher still works for this page; it just does not outlive a reload.
    return null
  }
}

let current: SeedStaffMember = findUser(storedUserId()) ?? DEFAULT_USER
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

/** The principal a request should act as. */
export function getActingUser(): SeedStaffMember {
  return current
}

export function setActingUser(id: string): void {
  const next = findUser(id)
  if (next === undefined) {
    throw new Error(`unknown seed staff id: ${id}`)
  }
  current = next
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next.id)
  } catch {
    // Same as above: losing persistence is not losing the session.
  }
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Re-renders when the switcher changes, without a context provider. */
export function useActingUser(): SeedStaffMember {
  return useSyncExternalStore(subscribe, getActingUser, getActingUser)
}

/** The headers every request carries while authentication is the stub. */
export function actingUserHeaders(): Record<string, string> {
  return { 'X-Acting-User': current.id }
}

/**
 * The switcher is development-only: it is not rendered in a production build.
 * The header itself is harmless there — the API refuses stub auth outright in
 * production — but offering a "mock login" button to staff would not be.
 *
 * The one exception is the staging build (`deploy/`), which runs on seed data
 * with stub auth deliberately on: it is built with `VITE_KPX_MOCK_AUTH=true` so
 * testers can act as each role. A real deployment never sets it.
 */
export const MOCK_USER_SWITCHER_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_KPX_MOCK_AUTH === 'true'
