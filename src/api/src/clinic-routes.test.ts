/**
 * S14's test gate: the role matrix, through the real router, staff guard and
 * error handler, on every module's routes as the app registers them.
 *
 * - **Each role × each route group** answers allow or refuse, as
 *   `permissions.ts` says. One read per group stands for the group: the guard
 *   is on the group's scope, so every route in it answers the same.
 * - A refused **write** is refused before its body is read: a role that may
 *   not take payments gets 403, not a validation error that reveals the shape.
 * - `GET /me` gives each role exactly the groups the guard lets through.
 * - The audit trail still records a receptionist's clinical write (S13).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../test/helpers/api.js'
import { CLINIC_ROUTES } from './clinic-routes.js'
import { PERMISSIONS, ROUTE_GROUPS, STAFF_ROLES, groupsFor, type RouteGroup, type StaffRole } from './platform/auth/permissions.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [...CLINIC_ROUTES] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

/** One seed person per role (`0109_people_access_seed.sql`). */
const AS: Record<StaffRole, string> = {
  Manager: 'u-mgr01',
  Doctor: 'u-doc01',
  Receptionist: 'u-rec01',
  Assistant: 'u-ast01',
  Accountant: 'u-acc01',
}

/** A read that stands for each group. */
const PROBE: Record<RouteGroup, string> = {
  people: '/api/clinic/patients',
  scheduling: '/api/clinic/scheduling-options',
  visits: '/api/clinic/visit-queue',
  followUps: '/api/clinic/follow-up-tasks',
  planning: '/api/clinic/planning-options',
  clinical: '/api/clinic/clinical-options',
  billing: '/api/clinic/patients/u-pat03/deposits',
  inventory: '/api/clinic/inventory',
  notifications: '/api/clinic/inbox',
  attendance: '/api/clinic/attendance/me',
  payroll: '/api/clinic/attendance/hourly-staff',
}

const cases = STAFF_ROLES.flatMap((role) =>
  ROUTE_GROUPS.map((group) => [role, group, PERMISSIONS[group].includes(role)] as const),
)

describe('the matrix — each role × each route group', () => {
  it.each(cases)('%s → %s: allowed = %s', async (role, group, allowed) => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: PROBE[group], as: AS[role] })
    if (allowed) {
      expect(response.statusCode).toBe(200)
    } else {
      expect(response.statusCode).toBe(403)
      expect(response.json()).toMatchObject({ error: { code: 'ROLE_NOT_PERMITTED' } })
    }
  })

  it('the manager reaches every group (decisions ruling 1)', () => {
    expect(groupsFor('Manager')).toEqual([...ROUTE_GROUPS])
  })

  it('every registered module belongs to a group, and every group has routes', () => {
    expect(new Set(CLINIC_ROUTES.map((r) => r.group))).toEqual(new Set(ROUTE_GROUPS))
  })
})

describe('refusals', () => {
  it('an assistant taking a payment is refused before the body is read', async () => {
    const t = api()
    const response = await t.inject({ method: 'POST', url: '/api/clinic/invoices/inv-05/payments', as: AS.Assistant, payload: {} })
    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({ error: { code: 'ROLE_NOT_PERMITTED' } })
  })

  it('the refusal is worded in the language asked for; its code does not change', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: PROBE.billing, as: AS.Doctor, headers: { 'accept-language': 'vi' } })
    expect(response.json()).toEqual({
      error: { code: 'ROLE_NOT_PERMITTED', message: 'vai trò của bạn không được truy cập phần này của phòng khám' },
    })
  })

  it('someone who is not staff is still refused by the staff guard first (401, not 403)', async () => {
    const t = api()
    expect((await t.inject({ method: 'GET', url: PROBE.billing, as: t.departedStaffId })).statusCode).toBe(401)
  })
})

describe('GET /me', () => {
  it.each(STAFF_ROLES)('%s: who I am, and exactly the groups the guard lets through', async (role) => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/clinic/me', as: AS[role] })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ id: AS[role], role, groups: groupsFor(role) })
  })
})

describe('the trail inside the matrix (S13)', () => {
  it("a receptionist's clinical write is allowed, and the trail records the receptionist", async () => {
    const t = api()
    const response = await t.inject({
      method: 'POST',
      url: '/api/clinic/patients/u-pat03/findings',
      as: AS.Receptionist,
      payload: { findings: [{ toothCode: '46', surfaces: 'O', conditionType: 'Caries' }] },
    })
    expect(response.statusCode).toBe(201)
    const id = response.json<{ findings: Array<{ id: string }> }>().findings[0]?.id
    expect(t.db.sqlite.prepare('SELECT recorded_by FROM clinical_entry_log WHERE entity_id = ?').get(id)).toEqual({
      recorded_by: 'u-rec01',
    })
  })
})
