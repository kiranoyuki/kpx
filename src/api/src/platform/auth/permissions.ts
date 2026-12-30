/**
 * Who may use the clinic app: the manager, for all of it (`decisions.md`,
 * 2026-12-22, replacing slice S14's role matrix).
 *
 * `requireStaff` (principal.ts) answers "is this person staff today?" from
 * `v_portal_access`. This file answers the next question: "do they sign in?"
 * Doctors, assistants, the desk and the accountant are still people the clinic
 * records work for, pays and rosters. Their role is bookkeeping: it labels an
 * entry and picks a commission rate, and it never decides whether an entry may
 * be made. Who did the work arrives as `doneBy` (`attribution.ts`).
 *
 * The check stays structural: every module's routes belong to one route group,
 * and the group's guard refuses before a body is read, so no handler checks a
 * role and no use case knows roles exist (`conventions.md` §15).
 *
 * Not a catalogue rule: the refusal is `ROLE_NOT_PERMITTED` with `rule: null`.
 */

import type { FastifyInstance, onRequestHookHandler } from 'fastify'

import { forbidden } from '../../shared/errors/AppError.js'

export const STAFF_ROLES = ['Manager', 'Doctor', 'Receptionist', 'Assistant', 'Accountant'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

export const ROUTE_GROUPS = ['people', 'scheduling', 'visits', 'followUps', 'planning', 'services', 'lab', 'clinical', 'billing', 'inventory', 'notifications', 'attendance', 'payroll', 'ledger', 'desk'] as const
export type RouteGroup = (typeof ROUTE_GROUPS)[number]

/** The roles that sign in. Every other staff role is bookkeeping. */
export const LOGIN_ROLES: readonly StaffRole[] = ['Manager']

export const ROLE_NOT_PERMITTED = 'ROLE_NOT_PERMITTED'

export function mayUse(role: string, group: RouteGroup): boolean {
  return ROUTE_GROUPS.includes(group) && (LOGIN_ROLES as readonly string[]).includes(role)
}

/** The groups a role reaches: all of them for the manager, none for anyone else. */
export function groupsFor(role: string): RouteGroup[] {
  return ROUTE_GROUPS.filter((group) => mayUse(role, group))
}

/** `onRequest` guard for one group; runs after `requireStaff` has set the principal. */
export function requireGroup(group: RouteGroup): onRequestHookHandler {
  return function groupGuard(request, _reply, done) {
    const principal = request.principal
    if (principal.kind !== 'staff' || !mayUse(principal.role, group)) {
      request.log.warn({ group, role: principal.kind === 'staff' ? principal.role : principal.kind }, 'role refused')
      throw forbidden(ROLE_NOT_PERMITTED)
    }
    done()
  }
}

/** A module's routes, registered in their own scope behind their group's guard. */
export type GroupedRoutes = ((app: FastifyInstance) => Promise<void>) & { readonly group: RouteGroup }

export function routeGroup(group: RouteGroup, routes: (app: FastifyInstance) => void | Promise<void>): GroupedRoutes {
  const plugin = async (app: FastifyInstance): Promise<void> => {
    await app.register(async (scope) => {
      scope.addHook('onRequest', requireGroup(group))
      await routes(scope)
    })
  }
  return Object.assign(plugin, { group })
}
