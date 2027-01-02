/**
 * Which role the clinic app is being looked at as (`decisions.md`, 2026-12-25).
 * It only hides pages and money on the screen. It is not a login and guards
 * nothing: every request still goes out as the manager (`shared/api/actingUser.ts`).
 */

import { useSyncExternalStore } from 'react'

export const VIEW_ROLES = ['Manager', 'Receptionist', 'Doctor'] as const
export type ViewRole = (typeof VIEW_ROLES)[number]

/** The places in the navigation each role sees; the manager sees them all. */
const PLACES: Readonly<Record<Exclude<ViewRole, 'Manager'>, readonly string[]>> = {
  Receptionist: ['/', '/calendar', '/labo'],
  Doctor: ['/patients', '/calendar', '/labo', '/ledger', '/questions'],
}

/** The detailed pages behind a place go with the place that links to them. */
const BEHIND: Readonly<Record<string, string>> = {
  reception: '/', chairs: '/', collect: '/', checkout: '/', 'follow-ups': '/', 'end-of-shift': '/',
  appointments: '/calendar', requests: '/calendar', chart: '/patients',
}

/** Where a role starts, and where it is sent from a page it does not see. */
export const homeOf = (role: ViewRole): string => (role === 'Doctor' ? '/patients' : '/')

export function canOpen(role: ViewRole, path: string): boolean {
  const [first = '', id = ''] = path.replace(/\?.*/, '').split('/').slice(1)
  if (role === 'Manager' || first === 'health') return true
  if (PLACES[role].includes(BEHIND[first] ?? `/${first}`)) return true
  // One patient or one plan still opens from a page that links to it, such as a card on Today; the list stays hidden.
  return id !== '' && (first === 'patients' || first === 'plans')
}

const STORAGE_KEY = 'kpx.viewRole'
const listeners = new Set<() => void>()
let viewRole = ((): ViewRole => {
  try {
    const kept = globalThis.sessionStorage?.getItem(STORAGE_KEY)
    return VIEW_ROLES.find((r) => r === kept) ?? 'Manager'
  } catch {
    // Storage can be unavailable (private mode); the choice still holds until a reload.
    return 'Manager'
  }
})()

/** Changes the role for this browser tab. */
export function setViewRole(role: ViewRole): void {
  viewRole = role
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, role)
  } catch {
    // Same as above.
  }
  for (const listener of listeners) listener()
}

export const useViewRole = (): ViewRole =>
  useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => viewRole, () => viewRole)

/** What the labos ask for their work is written down by the manager and the doctors; the reception only fills it in. */
export const useSetsLabPrices = (): boolean => useViewRole() !== 'Receptionist'

/** What a patient pays and owes, and what the clinic spends: everyone but the doctor, who sees the price of a service and of a labo's work (`decisions.md`, 2027-01-02). */
export const useSeesMoney = (): boolean => useViewRole() !== 'Doctor'
