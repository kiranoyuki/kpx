import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { planningRoutes } from './planning.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [planningRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => { for (const created of open.splice(0)) await created.close() })

async function createSpecialPlan(t: TestApi): Promise<string> {
  const created = await t.inject({ method: 'POST', url: '/api/clinic/plans', as: 'u-doc04', payload: {
    personId: 'u-pat02', doctorId: 'st-doc04', title: 'New orthodontic plan', paymentMode: 'Upfront',
  } })
  const planId = created.json<{ id: string }>().id
  const proposed = await t.inject({ method: 'POST', url: `/api/clinic/plans/${planId}/procedures`, as: 'u-doc04', payload: {
    serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer', plannedSessions: 1,
  } })
  expect(proposed.statusCode).toBe(201)
  return planId
}

describe('plan approval API', () => {
  it('submits a special plan and lets only the manager review it', async () => {
    const t = api()
    const planId = await createSpecialPlan(t)

    const submitted = await t.inject({ method: 'POST', url: `/api/clinic/plans/${planId}/submit`, as: 'u-doc04', payload: {
      clinicalJustification: 'Class II malocclusion with a complete growth record.',
    } })
    expect(submitted.statusCode).toBe(200)
    expect(submitted.json()).toMatchObject({ id: planId, status: 'PendingApproval', isSpecial: true })

    const forbidden = await t.inject({ method: 'POST', url: `/api/clinic/plans/${planId}/review`, as: 'u-doc04', payload: { decision: 'Approved' } })
    expect(forbidden.statusCode).toBe(403)
    expect(forbidden.json()).toMatchObject({ error: { code: 'ROLE_NOT_PERMITTED' } })

    const approved = await t.inject({ method: 'POST', url: `/api/clinic/plans/${planId}/review`, as: 'u-mgr01', payload: {
      decision: 'Approved', reviewNote: 'Approved after record review.',
    } })
    expect(approved.statusCode).toBe(200)
    expect(approved.json()).toMatchObject({ status: 'Active', decision: 'Approved' })

    const visible = await t.inject({ method: 'GET', url: `/api/clinic/plans/${planId}`, as: 'u-doc04' })
    expect(visible.json()).toMatchObject({ status: 'Active' })
  })

  it('rejects with a note and returns the plan to Draft', async () => {
    const t = api()
    const response = await t.inject({ method: 'POST', url: '/api/clinic/plans/tp-02/review', as: 'u-mgr01', payload: {
      decision: 'Rejected', reviewNote: 'Please add the latest CBCT report.',
    } })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'Draft', decision: 'Rejected' })
  })
})
