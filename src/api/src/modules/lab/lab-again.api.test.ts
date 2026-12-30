/** What happens to an order after it came back: sent again, fitted, put right, cancelled. The clinic's day is 2026-09-04. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const price = (priceVnd: number | null) => [{ procedureId: 'pr-08', priceVnd }]
/** A crown sent on 28 August for 1.600.000 đ, and received on the 31st unless it is still out. */
async function order(t: ManagerApi, { back = true, ...more }: { back?: boolean; prices?: object[] } = {}): Promise<string> {
  const [, made] = await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labName: 'Labo An Phú', shade: 'A2', sentOn: '2026-08-28', dueOn: '2026-08-31', prices: price(1_600_000), ...more })
  if (back) await t.post(`/lab-orders/${made.id}/receive`, { returnedOn: '2026-08-31' })
  return made.id
}
const again = (t: ManagerApi, id: string, more: object = {}) =>
  t.post(`/lab-orders/${id}/send-again`, { reason: 'LabFault', instructions: 'Sai màu.', sentOn: '2026-09-01', dueOn: '2026-09-08', ...more })
const read = async (t: ManagerApi) => (await t.get('/plans/tp-03/lab-orders'))[1].orders
const written = (t: ManagerApi) => ['lab', 'lab_order', 'lab_trip', 'lab_trip_price', 'lab_order_event'].map((table) => t.rows(`SELECT * FROM ${table}`))
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
const lines = async (t: ManagerApi) => (await t.get('/ledger?planId=tp-03&limit=100'))[1].entries.filter((e: { kind: string }) => e.kind === 'Lab').reverse()

describe('sending it again', () => {
  it.each(['TryIn', 'LabFault'])('%s: another trip, for nothing, however often', async (reason) => {
    const t = api()
    const id = await order(t)
    for (const day of ['2026-09-01', '2026-09-02', '2026-09-03']) {
      expect((await again(t, id, { reason, sentOn: day }))[0]).toBe(200)
      expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: day }))[0]).toBe(200)
    }
    expect((await read(t))[0]).toMatchObject({ state: 'Back', costVnd: 1_600_000, notWritten: 0, trips: [{ reason: 'First' }, { reason, number: 2, costVnd: 0, instructions: 'Sai màu.' }, {}, { number: 4 }] })
    expect(refusal(await again(t, id, { reason, sentOn: '2026-09-04', prices: price(1) }))).toEqual([422, 'LAB_REDO_FREE', 'prices'])
  })

  it("the clinic's own mistake can cost more, and that can be written later", async () => {
    const t = api()
    const id = await order(t)
    await again(t, id, { reason: 'ClinicFault', prices: price(700_000) })
    expect((await read(t))[0]).toMatchObject({ state: 'Out', costVnd: 2_300_000 })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-02' })
    await again(t, id, { reason: 'ClinicFault', sentOn: '2026-09-03' })
    expect((await read(t))[0]).toMatchObject({ costVnd: 2_300_000, notWritten: 1 })
  })

  it("the clinic's own mistake on a bridge costs one amount, not one for each tooth", async () => {
    const t = api()
    t.db.sqlite.exec(`UPDATE treatment_procedure SET service_category_id = 'dv00156', material_option_id = NULL WHERE id = 'pr-08';
      INSERT INTO procedure_tooth (id, procedure_id, tooth_code) VALUES ('x-37', 'pr-08', '37'), ('x-38', 'pr-08', '38')`)
    const id = await order(t)
    await again(t, id, { reason: 'ClinicFault', prices: price(500_000) })
    expect((await read(t))[0]).toMatchObject({ costVnd: 5_300_000, trips: [{ costVnd: 4_800_000 }, { costVnd: 500_000, prices: [{ units: 1 }] }] })
    await t.post(`/lab-orders/${id}/change`, { labId: t.row('SELECT id FROM lab').id, shade: 'A2', dueOn: '2026-09-08', prices: [{ number: 1, ...price(1_500_000)[0] }] })
    expect((await read(t))[0].costVnd).toBe(5_000_000)
    // The record book has what the service costs, not what one tooth does.
    expect((await lines(t)).find((e: { event: string }) => e.event === 'CostChanged')).toMatchObject({ amountVnd: 4_500_000, procedureId: 'pr-08' })
  })

  it('fitted work goes back too, also when the plan is completed, and is then no longer fitted', async () => {
    const t = api()
    const id = await order(t)
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-02' })
    t.db.sqlite.prepare("UPDATE treatment_plan SET status = 'Completed' WHERE id = 'tp-03'").run()
    expect(refusal(await again(t, id))).toEqual([422, 'LAB_DAY_TOO_EARLY', 'sentOn'])
    expect((await again(t, id, { sentOn: '2026-09-03' }))[0]).toBe(200)
    expect((await read(t))[0]).toMatchObject({ state: 'Out', fittedOn: null })
  })

  it.each([
    ['before it came back', { sentOn: '2026-08-30' }, [422, 'LAB_DAY_TOO_EARLY', 'sentOn']],
    ['a day still to come', { sentOn: '2026-09-05' }, [422, 'LAB_DAY_AFTER_TODAY', 'sentOn']],
    ['due before it is sent', { dueOn: '2026-08-31' }, [422, 'LAB_DUE_BEFORE_SENT', 'dueOn']],
    ['no word on what to do', { instructions: ' ' }, [400, 'VALIDATION_FAILED', 'instructions']],
  ])('refuses %s, and writes nothing', async (_what, more, expected) => {
    const t = api()
    const id = await order(t)
    const before = written(t)
    expect(refusal(await again(t, id, more))).toEqual(expected)
    expect(written(t)).toEqual(before)
  })

  it('refuses work that is at the labo, that is on a later order, or whose plan was cancelled', async () => {
    const t = api()
    const id = await order(t, { back: false })
    expect(refusal(await again(t, id))).toEqual([409, 'LAB_ORDER_MOVED_ON', undefined])
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-08-31' })
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-08-31' })
    const [, later] = await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labName: 'Labo khác', sentOn: '2026-09-01', dueOn: '2026-09-08' })
    expect(refusal(await again(t, id))).toEqual([409, 'LAB_ITEM_ALREADY_SENT', undefined])
    await t.post(`/lab-orders/${later.id}/cancel`, { reason: 'Ghi nhầm' })
    t.db.sqlite.prepare("UPDATE treatment_plan SET status = 'Cancelled' WHERE id = 'tp-03'").run()
    expect(refusal(await again(t, id))).toEqual([409, 'PLAN_CLOSED', undefined])
  })
})

describe('fitting it', () => {
  it('closes the order, so the service can go on another', async () => {
    const t = api()
    const id = await order(t)
    expect((await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-02', doneBy: 'u-doc01' }))[0]).toBe(200)
    expect((await read(t))[0]).toMatchObject({ state: 'Fitted', fittedOn: '2026-09-02' })
    expect(refusal(await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-02' }))).toEqual([409, 'LAB_ORDER_MOVED_ON', undefined])
    expect((await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labName: 'Labo khác', sentOn: '2026-09-03', dueOn: '2026-09-08' }))[0]).toBe(201)
  })

  it('not while it is at the labo, nor on a day before it came back', async () => {
    const t = api()
    const id = await order(t, { back: false })
    expect(refusal(await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-04' }))).toEqual([409, 'LAB_ORDER_MOVED_ON', undefined])
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-02' })
    expect(refusal(await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-01' }))).toEqual([422, 'LAB_DAY_TOO_EARLY', 'fittedOn'])
  })
})

describe('putting it right', () => {
  it('another labo, shade, day and cost, each a line in the record book; what did not change says nothing', async () => {
    const t = api()
    const id = await order(t, { back: false, prices: [] })
    const labId = t.row('SELECT id FROM lab').id
    expect((await t.post(`/lab-orders/${id}/change`, { labId, shade: 'A2', dueOn: '2026-08-31', prices: [{ number: 1, ...price(null)[0] }] }))[0]).toBe(200)
    expect(await lines(t)).toHaveLength(1)

    await t.post(`/lab-orders/${id}/change`, { labName: 'Labo Hoa Sen', shade: '', dueOn: '2026-09-09', prices: [{ number: 1, ...price(900_000)[0] }] })
    expect((await read(t))[0]).toMatchObject({ lab: { name: 'Labo Hoa Sen' }, shade: null, state: 'Out', costVnd: 900_000, notWritten: 0, trips: [{ dueOn: '2026-09-09' }] })
    const said = (await lines(t)).map((e: { event: string; detail: string | null; amountVnd: number | null }) => [e.event, e.detail, e.amountVnd])
    expect(said).toHaveLength(5)
    expect(said).toEqual(expect.arrayContaining([
      ['Sent', 'Labo An Phú', null], ['LabChanged', 'Labo Hoa Sen', null], ['ShadeChanged', null, null], ['DueChanged', '2026-09-09', null], ['CostChanged', 'Labo Hoa Sen', 900_000],
    ]))
    expect(t.row("SELECT was, now FROM lab_order_event WHERE event = 'LabChanged'")).toEqual({ was: 'Labo An Phú', now: 'Labo Hoa Sen' })
  })

  it('the price in any trip that may have one, and in no other', async () => {
    const t = api()
    const id = await order(t)
    await again(t, id, { reason: 'TryIn' })
    const labId = t.row('SELECT id FROM lab').id
    const at = (number: number, priceVnd: number, procedureId = 'pr-08') => ({ number, procedureId, priceVnd })
    const change = (prices: object[]) => t.post(`/lab-orders/${id}/change`, { labId, shade: 'A2', dueOn: '2026-09-08', prices })
    expect((await change([at(1, 1_500_000)]))[0]).toBe(200)
    expect((await read(t))[0].costVnd).toBe(1_500_000)
    const before = written(t)
    expect(refusal(await change([at(1, 1), at(2, 5)]))).toEqual([422, 'LAB_REDO_FREE', 'prices'])
    expect((await change([at(9, 5)]))[0]).toBe(404)
    expect((await change([at(1, 5, 'pr-07')]))[0]).toBe(404)
    expect(refusal(await t.post(`/lab-orders/${id}/change`, { labId, dueOn: '2026-08-31' }))).toEqual([422, 'LAB_DUE_BEFORE_SENT', 'dueOn'])
    expect(refusal(await t.post(`/lab-orders/${id}/change`, { labId: 'nobody', dueOn: '2026-09-08' }))[0]).toBe(422)
    expect(written(t)).toEqual(before)
  })
})

describe('cancelling it', () => {
  it('keeps the order and the reason, frees the service, and nothing more can be done with it', async () => {
    const t = api()
    const id = await order(t, { back: false })
    expect(refusal(await t.post(`/lab-orders/${id}/cancel`, { reason: ' ' }))).toEqual([400, 'VALIDATION_FAILED', 'reason'])
    expect((await t.post(`/lab-orders/${id}/cancel`, { reason: 'Nhầm kế hoạch' }))[0]).toBe(200)
    expect((await read(t))[0]).toMatchObject({ state: 'Cancelled', cancelReason: 'Nhầm kế hoạch' })
    expect((await lines(t)).at(-1)).toMatchObject({ event: 'Cancelled', reason: 'Nhầm kế hoạch' })
    const labId = t.row('SELECT id FROM lab').id
    for (const [step, body] of [['receive', { returnedOn: '2026-09-04' }], ['fit', { fittedOn: '2026-09-04' }], ['cancel', { reason: 'x' }], ['change', { labId, dueOn: '2026-09-08' }]] as const) {
      expect([step, ...refusal(await t.post(`/lab-orders/${id}/${step}`, body))]).toEqual([step, 409, 'LAB_ORDER_MOVED_ON', undefined])
    }
    expect((await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labId, sentOn: '2026-09-01', dueOn: '2026-09-08' }))[0]).toBe(201)
  })
})

describe('all of it or none', () => {
  it.each([
    ['send-again', { reason: 'TryIn', instructions: 'Làm tiếp', sentOn: '2026-09-01', dueOn: '2026-09-08' }],
    ['fit', { fittedOn: '2026-09-01' }],
    ['change', { labName: 'Labo Hoa Sen', shade: 'B1', dueOn: '2026-09-09', prices: [{ number: 1, ...price(5)[0] }] }],
    ['cancel', { reason: 'Ghi nhầm' }],
  ])('%s', async (step, body) => {
    const t = api()
    const id = await order(t)
    const before = written(t)
    t.breakWritesTo('lab_order_event')
    expect((await t.post(`/lab-orders/${id}/${step}`, body))[0]).toBe(500)
    expect(written(t)).toEqual(before)
  })
})
