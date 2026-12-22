/**
 * Removing an item after its plan was invoiced takes it off the invoice.
 * Regression: the invoice kept charging for work that was no longer planned,
 * and nothing said the patient was owed money.
 *
 * Prices on the test clock, before VAT at 10%: consultation (`sc-01`) 200,000,
 * scaling (`sc-02`) 500,000.
 */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

interface Billed { plan: string; items: string[]; invoice: string }

async function billed(t: ManagerApi, { sessions = 1, services = ['sc-01', 'sc-02'], discount = 0 } = {}): Promise<Billed> {
  const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Paid up front', paymentMode: 'Upfront' })
  const items: string[] = []
  for (const serviceCategoryId of services) items.push((await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId, plannedSessions: sessions }))[1].id)
  await t.post(`/plans/${plan.id}/acceptances`, { procedureIds: items })
  await t.post(`/plans/${plan.id}/start`)
  if (discount > 0) expect((await t.post(`/plans/${plan.id}/discount`, { percent: discount, expiresOn: '2026-12-31', reason: 'Regular' }))[0]).toBe(201)
  const [status, invoice] = await t.post(`/plans/${plan.id}/bill`, {}, `bill-${plan.id}`)
  expect(status).toBe(201)
  return { plan: plan.id, items, invoice: invoice.id }
}
const skip = (t: ManagerApi, id: string | undefined, fromStatus = 'Accepted') =>
  t.post(`/procedures/${id ?? ''}/decisions`, { fromStatus, toStatus: 'Skipped', reason: 'Changed their mind' })
const collect = (t: ManagerApi, id: string, amountVnd: number, key = 'pay') => t.post(`/invoices/${id}/collect`, { amountVnd, method: 'Cash' }, key)
const onPlan = async (t: ManagerApi, b: Billed) => {
  const { totalVnd, paidVnd, leftVnd, status, lines } = (await t.get(`/desk/plans/${b.plan}/invoices`))[1].invoices[0]
  return { totalVnd, paidVnd, leftVnd, status, lines: lines.length }
}

describe('removing an invoiced item', () => {
  it('not paid yet: the invoice asks only for the work that stays, and the original line is kept', async () => {
    const t = api()
    const b = await billed(t)
    expect(await onPlan(t, b)).toEqual({ totalVnd: 770_000, paidVnd: 0, leftVnd: 770_000, status: 'Issued', lines: 2 })

    expect((await skip(t, b.items[1]))[0]).toBe(201)
    expect(await onPlan(t, b)).toEqual({ totalVnd: 220_000, paidVnd: 0, leftVnd: 220_000, status: 'Issued', lines: 3 })
    expect((await collect(t, b.invoice, 220_001))[1].error.code).toBe('PAYMENT_EXCEEDS_BALANCE')
  })

  it('already paid: the difference is owed to the patient and can be refunded, no more', async () => {
    const t = api()
    const b = await billed(t)
    await collect(t, b.invoice, 770_000)
    await skip(t, b.items[1])
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 220_000, paidVnd: 770_000, leftVnd: -550_000, status: 'Paid' })

    expect((await t.post(`/invoices/${b.invoice}/refunds`, { amountVnd: 550_001, method: 'Cash' }, 'r1'))[1].error.code).toBe('REFUND_EXCEEDS_OWED')
    expect((await t.post(`/invoices/${b.invoice}/refunds`, { amountVnd: 550_000, method: 'Cash' }, 'r2'))[0]).toBe(201)
    expect(await onPlan(t, b)).toMatchObject({ paidVnd: 220_000, leftVnd: 0, status: 'Paid' })
  })

  it('part paid: what was paid counts towards the new total', async () => {
    const t = api()
    const b = await billed(t)
    await collect(t, b.invoice, 100_000)
    await skip(t, b.items[1])
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 220_000, leftVnd: 120_000, status: 'PartiallyPaid' })
  })

  it.each([0, 1])('money taken afterwards goes to the item that stays (item %i removed)', async (removed) => {
    const t = api()
    const b = await billed(t)
    await skip(t, b.items[removed])
    const { leftVnd } = await onPlan(t, b)
    expect((await collect(t, b.invoice, leftVnd))[0]).toBe(201)
    expect(t.rows('SELECT l.procedure_id FROM payment_allocation a JOIN invoice_line l ON l.id = a.invoice_line_id WHERE l.invoice_id = ?', b.invoice))
      .toEqual([{ procedure_id: b.items[1 - removed] }])
    expect(await onPlan(t, b)).toMatchObject({ leftVnd: 0, status: 'Paid' })
  })

  it('a discount is credited with the item: the patient gets back what they were charged, not the list price', async () => {
    const t = api()
    const b = await billed(t, { discount: 10 })
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 693_000 })
    await skip(t, b.items[1])
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 198_000 })
  })

  it('a session already done stays charged; only the ones that will not happen come off', async () => {
    const t = api()
    const b = await billed(t, { sessions: 2, services: ['sc-02'] })
    expect((await t.post(`/procedures/${b.items[0] ?? ''}/session-records`, { performedBy: 'st-doc01' }))[0]).toBe(201)
    expect((await skip(t, b.items[0], 'InProgress'))[0]).toBe(201)
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 275_000, leftVnd: 275_000 })
  })

  it('cancelling the plan credits everything not done', async () => {
    const t = api()
    const b = await billed(t)
    await collect(t, b.invoice, 770_000)
    expect((await t.post(`/plans/${b.plan}/cancel`, { reason: 'Moving away' }))[0]).toBe(200)
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 0, leftVnd: -770_000 })
  })

  it('an item somebody already credited by hand is not credited twice', async () => {
    const t = api()
    const b = await billed(t)
    const line = t.row('SELECT id FROM invoice_line WHERE procedure_id = ?', b.items[1]).id
    expect((await t.post(`/invoices/${b.invoice}/credits`, { lineId: line, reason: 'By hand' }))[0]).toBe(201)
    expect((await skip(t, b.items[1]))[0]).toBe(201)
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 220_000, lines: 3 })
  })

  it('on a draft the line is taken off, with no credit', async () => {
    const t = api()
    const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Draft bill', paymentMode: 'Upfront' })
    const [, item] = await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-02' })
    await t.post(`/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
    const [, invoice] = await t.post(`/plans/${plan.id}/invoices`)
    expect((await t.post(`/invoices/${invoice.id}/lines`, { procedureId: item.id }))[0]).toBe(201)
    await skip(t, item.id)
    expect(t.row('SELECT total, (SELECT count(*) FROM invoice_line WHERE invoice_id = invoice.id) AS lines FROM invoice WHERE id = ?', invoice.id)).toEqual({ total: 0, lines: 0 })
  })

  it('paying per session: a finished, invoiced session stays as it was', async () => {
    const t = api()
    const before = t.rows("SELECT id, total, status FROM invoice WHERE treatment_plan_id = 'tp-03'")
    expect((await skip(t, 'pr-07', 'Scheduled'))[0]).toBe(201)
    expect(t.rows("SELECT id, total, status FROM invoice WHERE treatment_plan_id = 'tp-03'")).toEqual(before)
  })

  it('rolls back: when the credit cannot be written the item stays on the plan', async () => {
    const t = api()
    const b = await billed(t)
    t.breakWritesTo('invoice_line')
    expect((await skip(t, b.items[1]))[0]).toBe(500)
    expect(t.row('SELECT status FROM treatment_procedure WHERE id = ?', b.items[1])).toEqual({ status: 'Accepted' })
    expect(await onPlan(t, b)).toMatchObject({ totalVnd: 770_000, lines: 2 })
  })
})

describe('GET /plans/:id/removal', () => {
  it.each([['one item', 1], ['the whole plan', null]] as const)('says beforehand exactly what removing %s does', async (_what, index) => {
    const t = api()
    const b = await billed(t, { discount: 7 })
    await collect(t, b.invoice, 500_000)
    const item = index === null ? null : b.items[index]
    const [status, said] = await t.get(`/plans/${b.plan}/removal${item === null ? '' : `?procedureId=${item ?? ''}`}`)
    expect(status).toBe(200)
    if (item === null) await t.post(`/plans/${b.plan}/cancel`, { reason: 'Moving away' })
    else await skip(t, item)

    const now = await onPlan(t, b)
    expect(said.invoices).toEqual([expect.objectContaining({ id: b.invoice, totalVnd: now.totalVnd, leftVnd: now.leftVnd })])
  })

  it('nothing to say before the plan is invoiced; an item of another plan is 404', async () => {
    const t = api()
    expect((await t.get('/plans/tp-03/removal?procedureId=pr-08'))[1]).toEqual({ invoices: [] })
    expect((await t.get('/plans/tp-03/removal?procedureId=pr-01'))[0]).toBe(404)
  })
})
