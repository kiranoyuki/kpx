/**
 * Who may use the staff side (`decisions.md`, 2026-12-22): the manager, all of
 * it; nobody else, any of it. The other staff roles are names written on
 * entries. Patients keep their own portal and cannot cross over.
 *
 * One read per group stands for the group: the guard is on the group's scope,
 * so every route in it answers the same.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../test/helpers/api.js'
import { CLINIC_ROUTES } from './clinic-routes.js'
import { ROUTE_GROUPS, type RouteGroup } from './platform/auth/permissions.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [...CLINIC_ROUTES] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const PROBE: Record<RouteGroup, string> = {
  people: '/api/clinic/patients',
  scheduling: '/api/clinic/scheduling-options',
  visits: '/api/clinic/visit-queue',
  followUps: '/api/clinic/follow-up-tasks',
  planning: '/api/clinic/planning-options',
  services: '/api/clinic/prices',
  lab: '/api/clinic/labs',
  clinical: '/api/clinic/clinical-options',
  billing: '/api/clinic/patients/u-pat03/deposits',
  inventory: '/api/clinic/inventory',
  notifications: '/api/clinic/inbox',
  attendance: '/api/clinic/attendance/me',
  payroll: '/api/clinic/attendance/hourly-staff',
  ledger: '/api/clinic/ledger',
  desk: '/api/clinic/desk/today',
}

const BOOKKEEPING = { Doctor: 'u-doc01', Receptionist: 'u-rec01', Assistant: 'u-ast01', Accountant: 'u-acc01' }

describe('who signs in', () => {
  it.each(ROUTE_GROUPS)('%s: the manager reaches it', async (group) => {
    const t = api()
    expect((await t.inject({ method: 'GET', url: PROBE[group], as: 'u-mgr01' })).statusCode).toBe(200)
  })

  it.each(Object.entries(BOOKKEEPING))('%s is a name in the books, not a login: every group refuses', async (_role, id) => {
    const t = api()
    for (const group of ROUTE_GROUPS) {
      const r = await t.inject({ method: 'GET', url: PROBE[group], as: id })
      expect([group, r.statusCode, r.json().error.code]).toEqual([group, 403, 'ROLE_NOT_PERMITTED'])
    }
  })

  it('a patient is not staff (401), and neither is someone who left', async () => {
    const t = api()
    for (const id of ['u-pat01', t.departedStaffId]) {
      expect((await t.inject({ method: 'GET', url: PROBE.desk, as: id })).statusCode).toBe(401)
    }
  })

  it('every registered module belongs to a group, and every group has routes', () => {
    expect(new Set(CLINIC_ROUTES.map((r) => r.group))).toEqual(new Set(ROUTE_GROUPS))
  })

  it('a refused write is refused before its body is read', async () => {
    const r = await api().inject({ method: 'POST', url: '/api/clinic/invoices/inv-05/payments', as: 'u-acc01', payload: {} })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })

  it('GET /me lists every group for the manager and none for a bookkeeping role', async () => {
    const t = api()
    expect((await t.inject({ method: 'GET', url: '/api/clinic/me', as: 'u-mgr01' })).json()).toMatchObject({ role: 'Manager', groups: [...ROUTE_GROUPS] })
    expect((await t.inject({ method: 'GET', url: '/api/clinic/me', as: 'u-rec01' })).json()).toMatchObject({ role: 'Receptionist', groups: [] })
  })
})

describe('who it is written down for', () => {
  const chart = (t: TestApi, toothCode: string, extra: object) =>
    t.inject({
      method: 'POST', url: '/api/clinic/patients/u-pat03/findings', as: 'u-mgr01',
      payload: { findings: [{ toothCode, surfaces: 'O', conditionType: 'Caries' }], ...extra },
    })
  const recordedBy = (t: TestApi, id: string | undefined) =>
    t.db.sqlite.prepare('SELECT recorded_by FROM clinical_entry_log WHERE entity_id = ?').get(id)

  it('the person named in doneBy; the manager when nobody is named — never a refusal', async () => {
    const t = api()
    const named = await chart(t, '46', { doneBy: 'u-doc04' })
    const blank = await chart(t, '47', {})
    expect([named.statusCode, blank.statusCode]).toEqual([201, 201])
    expect(recordedBy(t, named.json().findings[0]?.id)).toEqual({ recorded_by: 'u-doc04' })
    expect(recordedBy(t, blank.json().findings[0]?.id)).toEqual({ recorded_by: 'u-mgr01' })
  })
})
