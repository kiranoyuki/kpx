/**
 * What the signed-in staff member's role reaches (slice S14), read from
 * `GET /api/clinic/me`. The API's role matrix is the one answer
 * (`platform/auth/permissions.ts`); the app only draws it, so the navigation
 * and the 403s cannot disagree.
 */

import { useQuery } from '@tanstack/react-query'

import { useActingUser } from './actingUser'
import { apiFetch } from './client'

export type RouteGroup = 'people' | 'scheduling' | 'visits' | 'followUps' | 'planning' | 'services' | 'lab' | 'clinical' | 'billing' | 'inventory' | 'notifications' | 'attendance' | 'payroll' | 'ledger' | 'desk'

export interface Me {
  id: string
  name: string
  role: string
  groups: RouteGroup[]
}

/** Who the API says I am. Keyed by the acting user, so switching re-asks. */
export function useMe() {
  const actingUser = useActingUser()
  return useQuery({
    queryKey: ['me', actingUser.id],
    queryFn: () => apiFetch<Me>('/api/clinic/me'),
    staleTime: 60_000,
  })
}

/**
 * Whether the role reaches `group`: true, false, or undefined while the
 * answer is still loading (draw nothing yet rather than flash a refusal).
 */
export function useCanUse(group: RouteGroup | undefined): boolean | undefined {
  const me = useMe()
  if (group === undefined) return true
  if (me.data === undefined) return undefined
  return me.data.groups.includes(group)
}
