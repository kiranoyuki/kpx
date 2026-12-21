import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { mockPatientRoutes, patientPlanningRoutes } from './patient.routes.js'
import { planningRoutes } from './planning.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({
    routes: { clinic: [planningRoutes], patient: [patientPlanningRoutes], public: [mockPatientRoutes] },
  })
  open.push(created)
  return created
}
afterEach(async () => { for (const created of open.splice(0)) await created.close() })

describe('patient plan approvals', () => {
  it('shows pending approval, then the active plan and manager review', async () => {
    const t = api()
    const pending = await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat02' })
    expect(pending.json<{ plans: Array<{ id: string; status: string; approvals: Array<{ status: string }> }> }>().plans[0])
      .toMatchObject({ id: 'tp-02', status: 'PendingApproval', approvals: [{ status: 'Pending' }] })

    await t.inject({ method: 'POST', url: '/api/clinic/plans/tp-02/review', as: 'u-mgr01', payload: {
      decision: 'Approved', reviewNote: 'Approved after record review.',
    } })
    const approved = await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat02' })
    expect(approved.json<{ plans: Array<{ id: string; status: string; approvals: Array<{ status: string; reviewedByName: string }> }> }>().plans[0])
      .toMatchObject({ id: 'tp-02', status: 'Active', approvals: [{ status: 'Approved', reviewedByName: 'Nguyễn Thị Hương' }] })
  })

  it('scopes plans to the caller and includes discount approvals', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat03' })
    expect(response.statusCode).toBe(200)
    const body = response.json<{ plans: Array<{ id: string; approvals: Array<{ kind: string; status: string }> }> }>()
    expect(body.plans.map((plan) => plan.id)).toEqual(['tp-03'])
    expect(body.plans[0]?.approvals).toContainEqual(expect.objectContaining({ kind: 'Discount', status: 'Approved' }))
  })

  it('requires patient access, not merely a user or staff id', async () => {
    const t = api()
    expect((await t.inject({ method: 'GET', url: '/api/patient/plans' })).statusCode).toBe(401)
    const staffOnly = await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-mgr01' })
    expect(staffOnly.statusCode).toBe(401)
    expect(staffOnly.json()).toMatchObject({ error: { code: 'PATIENT_AUTH_REQUIRED' } })
  })

  it('returns the current patient and demo choices', async () => {
    const t = api()
    const me = await t.inject({ method: 'GET', url: '/api/patient/me', as: 'u-pat02' })
    expect(me.json()).toEqual({ id: 'u-pat02', name: 'Nguyễn Thị Lan Anh' })
    const choices = await t.inject({ method: 'GET', url: '/api/public/mock-patients' })
    expect(choices.statusCode).toBe(200)
    expect(choices.json<{ patients: Array<{ id: string }> }>().patients).toContainEqual({ id: 'u-pat02', name: 'Nguyễn Thị Lan Anh' })
  })
})
