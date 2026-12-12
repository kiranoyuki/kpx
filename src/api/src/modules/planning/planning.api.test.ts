/**
 * S4's test gate through the real router, the staff guard and the error
 * handler. Codes are asserted at the HTTP edge exactly as the client reads
 * them (`conventions.md` §8). The golden scenario is TT04: open the approved
 * plan, record what the patient accepts, and read the quote — today's items,
 * the total, what is due now and what falls to later installments.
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

describe('procedures and decisions', () => {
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

describe('TT04 — the desk quote', () => {
  interface QuoteBody {
    approved: boolean
    pricedOn: string
    items: Array<{ procedureId: string; status: string; amountVnd: number; dueTodayVnd: number; today: boolean }>
    totalVnd: number
    dueTodayVnd: number
    futureVnd: number
    futureInstallments: Array<{ procedureId: string; index: number; of: number; amountVnd: number }>
  }

  it('propose → accept → the quote shows the item, today’s amount and the future installment', async () => {
    const t = api()

    // The doctor proposes a 2-session zirconia crown on the approved plan…
    const proposed = await post(t, '/api/clinic/plans/tp-03/procedures', {
      serviceCategoryId: 'sc-06',
      materialOptionId: 'mo-crown-zir',
      plannedSessions: 2,
    })
    expect(proposed.statusCode).toBe(201)
    const crownId = proposed.json<{ id: string }>().id

    // …the patient accepts it at the desk…
    const accepted = await post(t, `/api/clinic/procedures/${crownId}/decisions`, {
      fromStatus: 'Proposed',
      toStatus: 'Accepted',
    })
    expect(accepted.statusCode).toBe(201)
    expect(accepted.json()).toMatchObject({ procedureStatus: 'Accepted' })

    // …and starts it today. pr-08 (PFM crown, Accepted) stays for later.
    const response = await get(t, `/api/clinic/plans/tp-03/quote?today=${crownId}`)

    expect(response.statusCode).toBe(200)
    const quote = response.json<QuoteBody>()
    expect(quote.approved).toBe(true)
    expect(quote.pricedOn).toBe('2026-09-04')
    expect(quote.items.map((i) => [i.procedureId, i.status, i.amountVnd, i.dueTodayVnd])).toEqual([
      ['pr-08', 'Accepted', 5_000_000, 0],
      [crownId, 'Accepted', 8_500_000, 4_250_000],
    ])
    expect(quote.totalVnd).toBe(13_500_000)
    expect(quote.dueTodayVnd).toBe(4_250_000)
    expect(quote.futureVnd).toBe(9_250_000)
    expect(quote.futureInstallments).toEqual([
      { procedureId: 'pr-08', index: 1, of: 2, amountVnd: 2_500_000 },
      { procedureId: 'pr-08', index: 2, of: 2, amountVnd: 2_500_000 },
      { procedureId: crownId, index: 2, of: 2, amountVnd: 4_250_000 },
    ])
  })

  it('flags a plan that is not the approved version', async () => {
    const t = api()
    const quote = (await get(t, '/api/clinic/plans/tp-02/quote')).json<QuoteBody & { planStatus: string }>()
    expect(quote).toMatchObject({ approved: false, planStatus: 'PendingApproval' })
  })

  it('422 REFERENCED_ROW_MISSING on today when a today item is not on the quote', async () => {
    const t = api()
    // pr-09 is Completed: nothing left to quote.
    const response = await get(t, '/api/clinic/plans/tp-03/quote?today=pr-09')
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'REFERENCED_ROW_MISSING', field: 'today' } })
  })
})

describe('staff guard', () => {
  it('401 without an acting staff member', async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/clinic/plans/tp-03' })
    expect(response.statusCode).toBe(401)
  })
})
