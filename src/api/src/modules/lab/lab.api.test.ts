/** Work at an outside labo, as the manager records it. The clinic's day is 2026-09-04, a plan with two open services is tp-03. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const CROWN = 'pr-08'
const ROOT = 'pr-07'
const order = { planId: 'tp-03', procedureIds: [CROWN], labName: 'Labo An Phú', labPhone: '028 5550 0101', shade: 'A2', sentOn: '2026-09-01', dueOn: '2026-09-03', costVnd: 1_600_000, doneBy: 'u-ast01' }

async function sent(t: ManagerApi, more: object = {}): Promise<string> {
  const [status, made] = await t.post('/lab-orders', { ...order, ...more })
  expect([status, made]).toEqual([201, { id: expect.any(String) as string }])
  return made.id
}
const ordersOf = async (t: ManagerApi, plan = 'tp-03') => (await t.get(`/plans/${plan}/lab-orders`))[1].orders
const written = (t: ManagerApi) => ['lab', 'lab_order', 'lab_order_item', 'lab_trip', 'lab_order_event'].map((table) => t.rows(`SELECT * FROM ${table}`))
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]

describe('sending work', () => {
  it('records the order on the plan, with a labo of its own added on the way', async () => {
    const t = api()
    await sent(t)
    expect((await t.get('/labs'))[1].labs).toEqual([{ id: expect.any(String), name: 'Labo An Phú', phone: '028 5550 0101' }])
    const [only] = await ordersOf(t)
    expect(only).toMatchObject({
      planId: 'tp-03', personId: 'u-pat03', lab: { name: 'Labo An Phú' }, shade: 'A2', items: [{ id: CROWN, teeth: [{ toothCode: '36' }] }],
      state: 'Late', daysLate: 1, costVnd: 1_600_000, costMissing: false, fittedOn: null,
      trips: [{ number: 1, reason: 'First', sentOn: '2026-09-01', dueOn: '2026-09-03', returnedOn: null, costVnd: 1_600_000 }],
    })
    expect(await ordersOf(t, 'tp-01')).toEqual([])
  })

  it('is late only after the day the labo named', async () => {
    const t = api()
    await sent(t, { dueOn: '2026-09-04' })
    expect((await ordersOf(t))[0]).toMatchObject({ state: 'Out', daysLate: 0 })
  })

  it('a cost not known yet is missing, not 0', async () => {
    const t = api()
    await sent(t, { costVnd: undefined })
    expect((await ordersOf(t))[0]).toMatchObject({ costVnd: 0, costMissing: true })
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

  it.each(['lab_order_item', 'lab_trip', 'lab_order_event'])('all of it or none: nothing stays when %s cannot be written', async (table) => {
    const t = api()
    t.breakWritesTo(table)
    expect((await t.post('/lab-orders', order))[0]).toBe(500)
    expect(written(t)).toEqual([[], [], [], [], []])
  })
})

describe('receiving it', () => {
  it('is back, on the day given, and takes the cost when it was not known', async () => {
    const t = api()
    const id = await sent(t, { costVnd: undefined })
    expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-03', costVnd: 900_000 }))[0]).toBe(200)
    expect((await ordersOf(t))[0]).toMatchObject({ state: 'Back', daysLate: 0, costVnd: 900_000, costMissing: false, trips: [{ returnedOn: '2026-09-03' }] })
  })

  it('never writes over a cost there is', async () => {
    const t = api()
    const id = await sent(t)
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-03', costVnd: 1 })
    expect((await ordersOf(t))[0].costVnd).toBe(1_600_000)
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
