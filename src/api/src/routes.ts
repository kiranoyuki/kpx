/**
 * The three route groups from `conventions.md` §15, and the only place a
 * principal is decided.
 *
 * Each group is an encapsulated Fastify scope with its own `onRequest` guard, so
 * a route's audience is a property of where it is registered rather than
 * something its handler has to remember. A module cannot accidentally expose a
 * clinic endpoint publicly: it would have to register it in the wrong group,
 * which is visible in one line of a diff.
 *
 * Inside `/api/clinic`, each module's routes sit in their own scope behind
 * their route group's role guard (`platform/auth/permissions.ts`, slice S14).
 * `GET /api/clinic/me` is the one route outside every group: any staff member
 * may ask who they are and which groups they reach, which is what the clinic
 * app's navigation is drawn from.
 *
 * `/api/patient/*` uses the same explicitly enabled mock header as the clinic
 * demo, scoped to the patient's own records. It is for seed/demo data only;
 * Phase J must replace the stub before real patient data is exposed.
 */

import type { SqliteDatabase } from '@kpx/db'
import type { FastifyInstance } from 'fastify'

import { groupsFor } from './platform/auth/permissions.js'
import { allowAnonymous, requirePatient, requireStaff } from './platform/auth/principal.js'

/** A module's routes. Modules start supplying these at step 16. */
export type RoutePlugin = (app: FastifyInstance) => void | Promise<void>

export interface RouteGroups {
  /** Staff only. Everything the internal app calls. */
  clinic?: RoutePlugin[]
  /** Unauthenticated, rate-limited. The only public write surface. */
  public?: RoutePlugin[]
  /** The signed-in patient's own records; demo auth only until Phase J. */
  patient?: RoutePlugin[]
}

export function registerRouteGroups(
  app: FastifyInstance,
  sqlite: SqliteDatabase,
  groups: RouteGroups = {},
): void {
  const guardStaff = requireStaff(sqlite)

  void app.register(
    async (clinic) => {
      clinic.addHook('onRequest', guardStaff)
      clinic.get('/me', async (request) => {
        const principal = request.principal
        if (principal.kind !== 'staff') return undefined
        return { id: principal.userId, name: principal.name, role: principal.role, groups: groupsFor(principal.role) }
      })
      for (const plugin of groups.clinic ?? []) await plugin(clinic)
    },
    { prefix: '/api/clinic' },
  )

  void app.register(
    async (pub) => {
      pub.addHook('onRequest', allowAnonymous)
      for (const plugin of groups.public ?? []) await plugin(pub)
    },
    { prefix: '/api/public' },
  )

  void app.register(
    async (patient) => {
      patient.addHook('onRequest', requirePatient(sqlite))
      patient.get('/me', async (request) => {
        const principal = request.principal
        if (principal.kind !== 'patient') return undefined
        return { id: principal.userId, name: principal.name }
      })
      for (const plugin of groups.patient ?? []) await plugin(patient)
    },
    { prefix: '/api/patient' },
  )
}
