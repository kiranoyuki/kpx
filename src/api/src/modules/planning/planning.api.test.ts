/**
 * S4's test gate through the real router, the staff guard and the error
 * handler. Codes are asserted at the HTTP edge exactly as the client reads
 * them (`conventions.md` §8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { planningRoutes } from './planning.routes.js'

const open: TestApi[] = []

function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [planningRoutes] } })
  open.push(created)
  return created
}

afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const post = (t: TestApi, url: string, payload: unknown) =>
  t.inject({ method: 'POST', url, as: t.staffId, payload: payload as Record<string, unknown> })
const get = (t: TestApi, url: string) => t.inject({ method: 'GET', url, as: t.staffId })

describe('plans', () => {
  it('201 opens a Draft plan, and it is listed for the patient', async () => {
    const t = api()

    const created = await post(t, '/api/clinic/plans', {
      personId: 'u-pat01',
      doctorId: 'st-doc01',
      title: 'Crown review',
    })
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({ id: 'test-1', status: 'Draft', paymentMode: 'PerSession' })

    const listed = await get(t, '/api/clinic/patients/u-pat01/plans')
    expect(listed.json<{ plans: Array<{ id: string }> }>().plans.map((p) => p.id)).toEqual(['test-1', 'tp-01'])
  })

  it('400 VALIDATION_FAILED names the missing title', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/plans', { personId: 'u-pat01', doctorId: 'st-doc01' })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'title' } })
  })

  it('GET /plans/:id returns procedures in sequence with the transitions rule 10 allows', async () => {
    const t = api()

    const response = await get(t, '/api/clinic/plans/tp-03')

    expect(response.statusCode).toBe(200)
    const plan = response.json<{ status: string; procedures: Array<{ id: string; status: string; nextStatuses: string[] }> }>()
    expect(plan.status).toBe('Active')
    expect(plan.procedures.map((p) => [p.id, p.status])).toEqual([
      ['pr-07', 'Scheduled'],
      ['pr-08', 'Accepted'],
      ['pr-09', 'Completed'],
    ])
    expect(plan.procedures[1]?.nextStatuses).toEqual(['Scheduled', 'Skipped'])
    expect(plan.procedures[2]?.nextStatuses).toEqual([])
  })

  it('404 for a plan that does not exist', async () => {
    const t = api()
    expect((await get(t, '/api/clinic/plans/tp-nope')).statusCode).toBe(404)
  })
})

describe('procedures', () => {
  it('422 PROC_MATERIAL_REQUIRED on materialOptionId (rule 13)', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/plans/tp-03/procedures', { serviceCategoryId: 'sc-06' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'PROC_MATERIAL_REQUIRED', field: 'materialOptionId' } })
  })

  it('422 PROC_MATERIAL_WRONG_CATEGORY on materialOptionId (rule 14)', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/plans/tp-03/procedures', {
      serviceCategoryId: 'sc-06',
      materialOptionId: 'mo-impl-oss',
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'PROC_MATERIAL_WRONG_CATEGORY', field: 'materialOptionId' } })
  })
})

describe('staff guard', () => {
  it('401 without an acting staff member', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/clinic/plans/tp-03' })
    expect(response.statusCode).toBe(401)
  })
})
