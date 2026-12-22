/**
 * Who the clinic app signs in as (`decisions.md`, 2026-12-22): the manager, and
 * nobody else. Doctors, assistants, receptionists and cashiers have no login;
 * their names go on each entry instead ("Ghi nhận cho", sent as `doneBy`).
 *
 * Until real authentication lands (`decisions.md`, 2026-09-05) this is the
 * seed's manager, sent as `X-Acting-User`. The API checks the id exactly as it
 * will a real session's, so this exercises the real guard.
 */

import { useSyncExternalStore } from 'react'

export interface Manager {
  id: string
  name: string
}

const MANAGER: Manager = { id: 'u-mgr01', name: 'Nguyễn Thị Hương' }

/** The principal every request acts as. */
export const getActingUser = (): Manager => MANAGER
export const useActingUser = (): Manager => MANAGER

/** The headers every request carries while authentication is the stub. */
export const actingUserHeaders = (): Record<string, string> => ({ 'X-Acting-User': MANAGER.id })

const STORAGE_KEY = 'kpx.signedOut'
const listeners = new Set<() => void>()
let signedOut = ((): boolean => {
  try {
    return globalThis.sessionStorage?.getItem(STORAGE_KEY) === '1'
  } catch {
    // Storage can be unavailable (private mode); signing out still works until a reload.
    return false
  }
})()

/** Shows the way in instead of the app, for this tab. */
export function setSignedOut(out: boolean): void {
  signedOut = out
  try {
    if (out) globalThis.sessionStorage?.setItem(STORAGE_KEY, '1')
    else globalThis.sessionStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Same as above.
  }
  for (const listener of listeners) listener()
}

export const useSignedOut = (): boolean =>
  useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => signedOut, () => signedOut)
