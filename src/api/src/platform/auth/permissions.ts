/**
 * Who may use which part of the clinic app (slice S14) — the authorisation
 * matrix inside `/api/clinic`, one step after the staff guard.
 *
 * `requireStaff` (principal.ts) answers "is this person staff today?" from
 * `v_portal_access`. This file answers the next question: "does their role
 * work in this part of the clinic?" It is structural — every module's routes
 * belong to exactly one route group, and the group decides — so no handler
 * checks a role, and no use case knows roles exist (`conventions.md` §15).
 *
 * | Group       | Manager | Doctor | Receptionist | Assistant | Accountant |
 * |-------------|:-------:|:------:|:------------:|:---------:|:----------:|
 * | people      |    ✓    |   ✓    |      ✓       |     ✓     |     ✓      |
 * | scheduling  |    ✓    |   ✓    |      ✓       |     ✓     |            |
 * | visits      |    ✓    |   ✓    |      ✓       |     ✓     |            |
 * | followUps   |    ✓    |   ✓    |      ✓       |     ✓     |     ✓      |
 * | planning    |    ✓    |   ✓    |      ✓       |     ✓     |            |
 * | clinical    |    ✓    |   ✓    |      ✓       |     ✓     |            |
 * | billing     |    ✓    |        |      ✓       |           |     ✓      |
 * | inventory   |    ✓    |   ✓    |      ✓       |     ✓     |            |
 * | notifications |  ✓    |   ✓    |      ✓       |     ✓     |     ✓      |
 * | attendance  |    ✓    |   ✓    |      ✓       |     ✓     |     ✓      |
 * | payroll     |    ✓    |        |              |           |     ✓      |
 *
 * - The manager may do every role's work (`decisions.md`, ruling 1).
 * - The receptionist reaches the clinical record: they transcribe for the
 *   doctor, and the trail records it (ruling 2, slice S13).
 * - Money belongs to the desk and the accountant. Doctors and assistants do
 *   not open invoices, take payments or hold deposits.
 * - Follow-ups and the end-of-shift sweep are an owner's queue, and any role
 *   can own a task (the seed has the accountant chasing a transfer and the
 *   assistant chasing supplies), so every role reaches them.
 * - Stock is the care team's (slice S15): the assistant receives deliveries
 *   and draws material at the chair, the doctor and the desk check what is
 *   left. The accountant does not count boxes.
 * - Everyone has an inbox (slice S16), so every role reaches notifications.
 * - Everyone reaches their own attendance (slice S18): the API answers each
 *   person with their own shifts, and only an hourly wage clocks in.
 * - Payroll is the manager's and the accountant's (slice S18 onward): other
 *   people's shifts, timesheets and corrections. Module 8's header keeps
 *   rates, entries and adjustments from the staff they concern.
 *
 * Not catalogue rules: the refusal is `ROLE_NOT_PERMITTED` with `rule: null`.
 */

import type { FastifyInstance, onRequestHookHandler } from 'fastify'

import { forbidden } from '../../shared/errors/AppError.js'

export const STAFF_ROLES = ['Manager', 'Doctor', 'Receptionist', 'Assistant', 'Accountant'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

export const ROUTE_GROUPS = ['people', 'scheduling', 'visits', 'followUps', 'planning', 'clinical', 'billing', 'inventory', 'notifications', 'attendance', 'payroll'] as const
export type RouteGroup = (typeof ROUTE_GROUPS)[number]

const EVERYONE: readonly StaffRole[] = STAFF_ROLES
const CARE_TEAM: readonly StaffRole[] = ['Manager', 'Doctor', 'Receptionist', 'Assistant']

export const PERMISSIONS: Readonly<Record<RouteGroup, readonly StaffRole[]>> = {
  people: EVERYONE,
  scheduling: CARE_TEAM,
  visits: CARE_TEAM,
  followUps: EVERYONE,
  planning: CARE_TEAM,
  clinical: CARE_TEAM,
  billing: ['Manager', 'Receptionist', 'Accountant'],
  inventory: CARE_TEAM,
  notifications: EVERYONE,
  attendance: EVERYONE,
  payroll: ['Manager', 'Accountant'],
}

export const ROLE_NOT_PERMITTED = 'ROLE_NOT_PERMITTED'

export function mayUse(role: string, group: RouteGroup): boolean {
  return (PERMISSIONS[group] as readonly string[]).includes(role)
}

/** The groups a role reaches, in the matrix's order — what the clinic app's nav shows. */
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
