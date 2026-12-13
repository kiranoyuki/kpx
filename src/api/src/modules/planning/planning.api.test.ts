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

  it('409 DECISION_FROM_STATUS_MISMATCH for a stale decision (rule 8)', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-08/decisions', {
      fromStatus: 'Proposed',
      toStatus: 'Accepted',
    })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ error: { code: 'DECISION_FROM_STATUS_MISMATCH', field: 'fromStatus' } })
  })

  it('422 DECISION_ILLEGAL_TRANSITION on toStatus (rule 10)', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-04/decisions', {
      fromStatus: 'Proposed',
      toStatus: 'Completed',
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'DECISION_ILLEGAL_TRANSITION', field: 'toStatus' } })
  })

  it('422 DECISION_NEEDS_REASON when declining without a reason', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-04/decisions', {
      fromStatus: 'Proposed',
      toStatus: 'Declined',
    })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'DECISION_NEEDS_REASON', field: 'reason' } })
  })

  it('400 when fromStatus is omitted: the client must say what it saw', async () => {
    const t = api()
    const response = await post(t, '/api/clinic/procedures/pr-04/decisions', { toStatus: 'Accepted' })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'fromStatus' } })
  })

  it('the trail keeps the informed refusal and the re-proposal, oldest first', async () => {
    const t = api()

    const response = await get(t, '/api/clinic/procedures/pr-09/decisions')

    const trail = response.json<{ decisions: Array<{ id: string; toStatus: string; reason: string | null; riskExplained: boolean | null }> }>().decisions
    expect(trail.map((d) => d.toStatus)).toEqual([
      'Proposed', 'Declined', 'Proposed', 'Accepted', 'Scheduled', 'InProgress', 'Completed',
    ])
    expect(trail[1]).toMatchObject({ id: 'd-27', riskExplained: true })
  })

  // Rules 11 and 12: procedure_decision is append-only. The API keeps it so by
  // registering no route that could change or remove a decision.
  it.each([
    ['PUT', '/api/clinic/procedures/pr-09/decisions/d-27'],
    ['PATCH', '/api/clinic/procedures/pr-09/decisions/d-27'],
    ['DELETE', '/api/clinic/procedures/pr-09/decisions/d-27'],
    ['DELETE', '/api/clinic/procedures/pr-09/decisions'],
    ['PATCH', '/api/clinic/procedures/pr-09/decisions'],
  ] as const)('11/12 — %s %s does not exist', async (method, url) => {
    const t = api()

    const response = await t.inject({ method, url, as: t.staffId, payload: { toStatus: 'Proposed' } })

    expect(response.statusCode).toBe(404)
    expect(
      t.db.sqlite.prepare("SELECT count(*) AS n FROM procedure_decision WHERE procedure_id = 'pr-09'").get(),
    ).toEqual({ n: 7 })
  })
})

describe('staff guard', () => {
  it('401 without an acting staff member', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/clinic/plans/tp-03' })
    expect(response.statusCode).toBe(401)
  })
})
