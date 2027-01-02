/** Work at an outside labo, as the manager records it. The clinic's day is 2026-09-04, a plan with two open services is tp-03. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const CROWN = 'pr-08'
const ROOT = 'pr-07'
const order = { planId: 'tp-03', procedureIds: [CROWN], labName: 'Labo An Phú', labPhone: '028 5550 0101', shade: 'A2', sentOn: '2026-09-01', dueOn: '2026-09-03', doneBy: 'u-ast01' }
const PRICED = { prices: [{ procedureId: CROWN, priceVnd: 1_600_000 }] }

async function sent(t: ManagerApi, more: object = {}): Promise<string> {
  const [status, made] = await t.post('/lab-orders', { ...order, ...more })
  expect([status, made]).toEqual([201, { id: expect.any(String) as string }])
  return made.id
}
/** A bridge on these teeth, open on the plan. */
function bridgeOn(t: ManagerApi, teeth: string[], id = 'pr-bridge'): string {
  t.db.sqlite.prepare("INSERT INTO treatment_procedure (id, treatment_plan_id, service_category_id, sequence, status, unit_price) VALUES (?, 'tp-03', 'dv00156', (SELECT max(sequence) + 1 FROM treatment_procedure WHERE treatment_plan_id = 'tp-03'), 'Accepted', 1000000)").run(id)
  for (const code of teeth) t.db.sqlite.prepare('INSERT INTO procedure_tooth (id, procedure_id, tooth_code) VALUES (?, ?, ?)').run(`${id}-${code}`, id, code)
  return id
}
const ordersOf = async (t: ManagerApi, plan = 'tp-03') => (await t.get(`/plans/${plan}/lab-orders`))[1].orders
const written = (t: ManagerApi) => ['lab', 'lab_order', 'lab_order_item', 'lab_trip', 'lab_trip_price', 'lab_order_event'].map((table) => t.rows(`SELECT * FROM ${table}`))
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]

describe('sending work', () => {
  it('records the order on the plan, with a labo of its own added on the way', async () => {
    const t = api()
    await sent(t, PRICED)
    expect((await t.get('/labs'))[1].labs).toEqual([{ id: expect.any(String), name: 'Labo An Phú', phone: '028 5550 0101' }])
    const [only] = await ordersOf(t)
    expect(only).toMatchObject({
      planId: 'tp-03', personId: 'u-pat03', lab: { name: 'Labo An Phú' }, shade: 'A2', items: [{ id: CROWN, teeth: [{ toothCode: '36' }] }],
      state: 'Late', daysLate: 1, costVnd: 1_600_000, notWritten: 0, fittedOn: null,
      trips: [{ number: 1, reason: 'First', sentOn: '2026-09-01', dueOn: '2026-09-03', returnedOn: null, prices: [{ procedureId: CROWN, priceVnd: 1_600_000, units: 1 }], costVnd: 1_600_000 }],
    })
    expect(await ordersOf(t, 'tp-01')).toEqual([])
  })

  it('is late only after the day the labo named', async () => {
    const t = api()
    await sent(t, { dueOn: '2026-09-04' })
    expect((await ordersOf(t))[0]).toMatchObject({ state: 'Out', daysLate: 0 })
  })

  it('each service has its own price; one not known yet is missing, not 0', async () => {
    const t = api()
    await sent(t, { procedureIds: [ROOT, CROWN], ...PRICED })
    expect((await ordersOf(t))[0]).toMatchObject({ costVnd: 1_600_000, notWritten: 1, trips: [{ notWritten: 1, prices: [{ procedureId: ROOT, priceVnd: null }, { procedureId: CROWN, priceVnd: 1_600_000 }] }] })
  })

  it('a bridge has the price of one tooth, times its teeth', async () => {
    const t = api()
    await sent(t, { procedureIds: [bridgeOn(t, ['24', '25', '26'])], prices: [{ procedureId: 'pr-bridge', priceVnd: 700_000 }] })
    expect((await ordersOf(t))[0]).toMatchObject({ costVnd: 2_100_000, trips: [{ costVnd: 2_100_000, prices: [{ priceVnd: 700_000, units: 3 }] }] })
  })

  it('goes to a labo the clinic has, and its name is taken however it is typed', async () => {
    const t = api()
    await sent(t)
    expect(refusal(await t.post('/lab-orders', { ...order, procedureIds: [ROOT], labName: 'labo  an phu' }))).toEqual([409, 'LAB_NAME_TAKEN', 'labName'])
    const labId = t.row('SELECT id FROM lab').id
    await sent(t, { procedureIds: [ROOT], labName: undefined, labId })
    expect(t.rows('SELECT id FROM lab')).toHaveLength(1)
    expect(refusal(await t.post('/lab-orders', { ...order, labId }))).toEqual([400, 'VALIDATION_FAILED', 'labId'])
    expect(refusal(await t.post('/lab-orders', { ...order, planId: 'tp-01', procedureIds: ['pr-04'], labName: undefined, labId: 'lab-nobody' }))).toEqual([422, 'REFERENCED_ROW_MISSING', undefined])
  })

  it.each([
    ['a finished plan', { planId: 'tp-04', procedureIds: ['pr-10'] }, [409, 'PLAN_CLOSED', undefined]],
    ['a plan there is not', { planId: 'tp-99' }, [404, 'NOT_FOUND', undefined]],
    ['a service of another plan', { procedureIds: [CROWN, 'pr-04'] }, [422, 'LAB_ITEM_NOT_OPEN', 'procedureIds']],
    ['a finished service', { planId: 'tp-01', procedureIds: ['pr-02'] }, [422, 'LAB_ITEM_NOT_OPEN', 'procedureIds']],
    ['no service', { procedureIds: [] }, [400, 'VALIDATION_FAILED', 'procedureIds']],
    ['a day still to come', { sentOn: '2026-09-05', dueOn: '2026-09-09' }, [422, 'LAB_DAY_AFTER_TODAY', 'sentOn']],
    ['due before it is sent', { dueOn: '2026-08-31' }, [422, 'LAB_DUE_BEFORE_SENT', 'dueOn']],
    ['a price for what is not sent', { prices: [{ procedureId: ROOT, priceVnd: 1 }] }, [400, 'VALIDATION_FAILED', 'prices']],
    ['a price below 0', { prices: [{ procedureId: CROWN, priceVnd: -1 }] }, [400, 'VALIDATION_FAILED', 'prices.0.priceVnd']],
  ])('refuses %s, and writes nothing', async (_what, more, expected) => {
    const t = api()
    const before = written(t)
    expect(refusal(await t.post('/lab-orders', { ...order, ...more }))).toEqual(expected)
    expect(written(t)).toEqual(before)
  })

  it('a service is on one open order at a time', async () => {
    const t = api()
    await sent(t)
    const before = written(t)
    expect(refusal(await t.post('/lab-orders', { ...order, procedureIds: [ROOT, CROWN], labName: 'Labo khác' }))).toEqual([409, 'LAB_ITEM_ALREADY_SENT', 'procedureIds'])
    expect(written(t)).toEqual(before)
  })

  it.each(['lab_order_item', 'lab_trip', 'lab_trip_price', 'lab_order_event'])('all of it or none: nothing stays when %s cannot be written', async (table) => {
    const t = api()
    t.breakWritesTo(table)
    expect((await t.post('/lab-orders', order))[0]).toBe(500)
    expect(written(t)).toEqual([[], [], [], [], [], []])
  })
})

describe('receiving it', () => {
  it('is back, on the day given; takes the prices that were not known, and never writes over one there is', async () => {
    const t = api()
    const id = await sent(t, { procedureIds: [ROOT, CROWN], ...PRICED })
    expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-03', prices: [{ procedureId: ROOT, priceVnd: 900_000 }, { procedureId: CROWN, priceVnd: 1 }] }))[0]).toBe(200)
    expect((await ordersOf(t))[0]).toMatchObject({ state: 'Back', daysLate: 0, costVnd: 2_500_000, notWritten: 0, trips: [{ returnedOn: '2026-09-03' }] })
  })

  it('all of it or none, the prices too', async () => {
    const t = api()
    const id = await sent(t)
    const before = written(t)
    t.breakWritesTo('lab_trip_price')
    expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04', prices: [{ procedureId: CROWN, priceVnd: 5 }] }))[0]).toBe(500)
    expect(written(t)).toEqual(before)
  })

  it.each([
    ['before it was sent', '2026-08-31', 'LAB_DAY_TOO_EARLY'],
    ['still to come', '2026-09-05', 'LAB_DAY_AFTER_TODAY'],
  ])('refuses a day %s', async (_what, returnedOn, code) => {
    const t = api()
    const id = await sent(t)
    expect(refusal(await t.post(`/lab-orders/${id}/receive`, { returnedOn }))).toEqual([422, code, 'returnedOn'])
  })

  it('once: the second press is refused, and so is an order there is not', async () => {
    const t = api()
    const id = await sent(t)
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' })
    expect(refusal(await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' }))).toEqual([409, 'LAB_ORDER_MOVED_ON', undefined])
    expect((await t.post('/lab-orders/nothing/receive', { returnedOn: '2026-09-04' }))[0]).toBe(404)
  })

  it('all of it or none', async () => {
    const t = api()
    const id = await sent(t)
    const before = written(t)
    t.breakWritesTo('lab_order_event')
    expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' }))[0]).toBe(500)
    expect(written(t)).toEqual(before)
  })
})

describe('what a labo asked last time', () => {
  const prices = async (t: ManagerApi, plan: string, item: string) => (await t.get(`/plans/${plan}/lab-prices`))[1].services.find((s: { procedureId: string }) => s.procedureId === item)

  it('is known for the same service in the same material, for each labo, from the latest day it was sent', async () => {
    const t = api()
    expect(await prices(t, 'tp-03', CROWN)).toEqual({ procedureId: CROWN, units: 1, last: [] })
    // The other patient's crown is of another material until it is made the same.
    const made = (labName: string, sentOn: string, priceVnd: number | null) => sent(t, { labName, sentOn, dueOn: '2026-09-04', prices: [{ procedureId: CROWN, priceVnd }] })
    const first = await made('Labo An Phú', '2026-08-20', 800_000)
    expect((await prices(t, 'tp-01', 'pr-04')).last).toEqual([])
    t.db.sqlite.prepare("UPDATE treatment_procedure SET material_option_id = 'mo-crown-pfm' WHERE id = 'pr-04'").run()
    const labId = t.row('SELECT id FROM lab').id
    const at = (priceVnd: number, sentOn: string) => ({ labId, sentOn, prices: [{ item: null, unit: null, units: 1, priceVnd }] })
    expect((await prices(t, 'tp-01', 'pr-04')).last).toEqual([at(800_000, '2026-08-20')])

    // Sent again after it was fitted, dearer: the latest counts. One with no price, and one that was cancelled, do not.
    await t.post(`/lab-orders/${first}/receive`, { returnedOn: '2026-08-21' })
    await t.post(`/lab-orders/${first}/fit`, { fittedOn: '2026-08-21' })
    await sent(t, { labName: undefined, labId, sentOn: '2026-08-25', prices: [{ procedureId: CROWN, priceVnd: 850_000 }] })
    expect((await prices(t, 'tp-01', 'pr-04')).last).toEqual([at(850_000, '2026-08-25')])
    const second = t.row("SELECT lab_order_id AS id FROM lab_trip WHERE sent_on = '2026-08-25'").id as string
    await t.post(`/lab-orders/${second}/cancel`, { reason: 'Ghi nhầm' })
    await made('Labo Hoa Sen', '2026-09-01', null)
    expect((await prices(t, 'tp-01', 'pr-04')).last).toEqual([at(800_000, '2026-08-20')])
  })

  it('of a bridge is that of one tooth, whatever its length', async () => {
    const t = api()
    await sent(t, { procedureIds: [bridgeOn(t, ['24', '25', '26'])], prices: [{ procedureId: 'pr-bridge', priceVnd: 700_000 }] })
    bridgeOn(t, ['34', '35', '36', '37'], 'pr-longer')
    expect(await prices(t, 'tp-03', 'pr-longer')).toMatchObject({ units: 4, last: [{ prices: [{ priceVnd: 700_000, units: 3 }] }] })
    expect((await t.get('/plans/tp-99/lab-prices'))[0]).toBe(404)
  })
})

describe('in the record book', () => {
  it('says what was sent and received, where, and by whom; the person can be corrected', async () => {
    const t = api()
    const id = await sent(t, { procedureIds: [CROWN, ROOT], instructions: 'Tiếp điểm nhẹ.' })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04', doneBy: 'u-rec01' })
    const lines = async () => (await t.get('/ledger?planId=tp-03&limit=100'))[1].entries.filter((e: { kind: string }) => e.kind === 'Lab')
    const names = t.rows("SELECT sc.name FROM treatment_procedure pr JOIN service_category sc ON sc.id = pr.service_category_id WHERE pr.id IN ('pr-07','pr-08') ORDER BY pr.sequence").map((r) => r.name).join('; ')
    const all = await lines()
    expect(all).toHaveLength(2)
    expect(all.find((e: { event: string }) => e.event === 'Sent')).toMatchObject({ subject: names, detail: 'Labo An Phú', note: 'Tiếp điểm nhẹ.', amountVnd: null, personId: 'u-pat03', people: [{ userId: 'u-ast01' }] })
    const back = all.find((e: { event: string }) => e.event === 'Returned')
    expect(back).toMatchObject({ detail: 'Labo An Phú', people: [{ userId: 'u-rec01', entryKind: 'Lab' }] })
    expect((await t.post('/ledger/corrections', { entryKind: 'Lab', entryId: back.entryId, nowBy: 'u-ast01' }))[0]).toBe(201)
    expect((await lines()).find((e: { event: string }) => e.event === 'Returned').people).toMatchObject([{ userId: 'u-ast01', wasName: expect.any(String) as string }])
  })
})
