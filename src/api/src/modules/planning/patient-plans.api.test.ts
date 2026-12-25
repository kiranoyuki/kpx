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

describe('the patient\'s own plans', () => {
  it('shows the plan under way and why the special service is recommended', async () => {
    const plans = await api().inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat02' })
    expect(plans.json<{ plans: unknown[] }>().plans[0])
      .toMatchObject({ id: 'tp-02', status: 'Active', discounts: [], specialServices: [{ service: 'Orthodontic Braces', reason: expect.stringContaining('Class II div 1') as string }] })
  })

  it('gives each reason once, and none for a service the patient turned down', async () => {
    const t = api()
    const special = async () => (await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat02' })).json<{ plans: Array<{ specialServices: unknown[] }> }>().plans[0]?.specialServices
    t.db.sqlite.exec(`INSERT INTO special_procedure_proposal (id, treatment_plan_id, proposed_by, service_category_id, clinical_justification, status, reviewed_by, reviewed_at)
      SELECT 'sp-again', treatment_plan_id, proposed_by, service_category_id, clinical_justification, status, reviewed_by, reviewed_at FROM special_procedure_proposal WHERE id = 'sp-02'`)
    expect(await special()).toHaveLength(1)
    t.db.sqlite.exec("UPDATE treatment_procedure SET status = 'Declined' WHERE id = 'pr-06'")
    expect(await special()).toEqual([])
  })

  it('scopes plans to the caller and includes discounts', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/patient/plans', as: 'u-pat03' })
    expect(response.statusCode).toBe(200)
    const body = response.json<{ plans: Array<{ id: string; discounts: Array<{ status: string }> }> }>()
    expect(body.plans.map((plan) => plan.id)).toEqual(['tp-03'])
    expect(body.plans[0]?.discounts).toContainEqual(expect.objectContaining({ status: 'Approved' }))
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
