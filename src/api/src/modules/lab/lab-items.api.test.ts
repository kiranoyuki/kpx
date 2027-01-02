/** Several items for one service on a "phiếu labo", each with a number and a price. The clinic's day is 2026-09-04. */

import { beforeEach, describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
let t: ManagerApi
let labId: string

const CROWN = 'pr-08'
const ROOT = 'pr-07'
const line = (item: string | null, units: number, priceVnd: number | null, more: object = {}) => ({ procedureId: CROWN, item, unit: item && 'cái', units, priceVnd, ...more })
const FRAME = [line('Khung liên kết', 1, 450_000), line('Attach đơn', 2, 250_000), line('Ron Attach', 2, null)]
const send = (prices: object[], more: object = {}) => t.post('/lab-orders', { planId: 'tp-03', procedureIds: [CROWN], labId, shade: 'A2', sentOn: '2026-09-01', dueOn: '2026-09-08', prices, ...more })
const sent = async (prices: object[], more: object = {}): Promise<string> => {
  const [status, made] = await send(prices, more)
  expect([status, made]).toEqual([201, { id: expect.any(String) as string }])
  return made.id
}
const change = (id: string, prices: object[], more: object = {}) => t.post(`/lab-orders/${id}/change`, { labId, shade: 'A2', dueOn: '2026-09-08', prices: prices.map((p) => ({ number: 1, ...p })), ...more })
const order = async (id: string) => (await t.get('/plans/tp-03/lab-orders'))[1].orders.find((o: { id: string }) => o.id === id)
const listed = async () => (await t.get('/labs/products'))[1].labs[0].products.map((p: object) => ({ ...p, id: undefined }))
const written = () => ['lab', 'lab_product', 'lab_order', 'lab_trip', 'lab_trip_price', 'lab_order_event'].map((table) => t.rows(`SELECT * FROM ${table}`))
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
const lines = async () => (await t.get('/ledger?planId=tp-03&limit=100'))[1].entries.filter((e: { kind: string }) => e.kind === 'Lab').map((e: { event: string; detail: string | null; amountVnd: number | null }) => [e.event, e.detail, e.amountVnd])

beforeEach(async () => {
  t = api()
  labId = (await t.post('/labs', { name: 'Labo An Phú' }))[1].id
})

describe('sending several items for one service', () => {
  it('keeps each with its number and price, in the order they were given; the cost is their sum', async () => {
    const id = await sent([...FRAME, { procedureId: ROOT, priceVnd: 100_000 }], { procedureIds: [CROWN, ROOT] })
    expect(await order(id)).toMatchObject({ costVnd: 1_050_000, notWritten: 1 })
    expect((await order(id)).trips[0].prices).toEqual([{ procedureId: ROOT, item: null, unit: null, units: 1, priceVnd: 100_000 }, ...FRAME])
    expect((await t.get('/labs/costs'))[1]).toMatchObject({ totalVnd: 1_050_000, notWritten: 1, labs: [{ trips: [{ prices: [{}, {}, {}, {}] }] }] })
  })

  it('goes without any item, and then a price is missing', async () => {
    const id = await sent([])
    expect((await order(id)).trips[0]).toMatchObject({ notWritten: 1, prices: [{ procedureId: CROWN, item: null, unit: null, units: 1, priceVnd: null }] })
  })

  it("keeps what it was sent with, whatever happens to the labo's list", async () => {
    const product = (await t.post(`/labs/${labId}/products`, { name: 'Khung liên kết', unit: 'cái', priceVnd: 450_000 }))[1].id
    const id = await sent(FRAME)
    await t.post(`/lab-products/${product}`, { name: 'Khung mới', priceVnd: 9 })
    await t.post('/lab-products/remove', { productIds: [product] })
    expect((await order(id)).trips[0].prices).toEqual(FRAME)
  })

  it("puts an item on the labo's list when asked to, unless it is there already", async () => {
    await t.post(`/labs/${labId}/products`, { name: 'Khung liên kết', unit: 'khung', priceVnd: 400_000 })
    await sent([line('KHUNG LIÊN KẾT', 1, 1, { addToList: true }), line('Răng Justy', 4, 50_000, { addToList: true }), line('răng justy', 1, 60_000, { addToList: true }), line('Ron Attach', 2, 80_000)])
    expect(await listed()).toEqual([{ name: 'Khung liên kết', unit: 'khung', priceVnd: 400_000, note: null }, { name: 'Răng Justy', unit: 'cái', priceVnd: 50_000, note: null }])
  })

  it.each([
    ['no number', line('Attach đơn', 0, 1), 'prices.0.units'],
    ['part of one', line('Attach đơn', 1.5, 1), 'prices.0.units'],
    ['a price below 0', line('Attach đơn', 1, -1), 'prices.0.priceVnd'],
  ])('refuses %s', async (_what, given, field) => {
    const before = written()
    expect(refusal(await send([given]))).toEqual([400, 'VALIDATION_FAILED', field])
    expect(written()).toEqual(before)
  })

  it.each(['lab_product', 'lab_trip_price'])('all of it or none: nothing stays when %s cannot be written', async (table) => {
    const before = written()
    t.breakWritesTo(table)
    expect((await send([line('Răng Justy', 4, 50_000, { addToList: true })]))[0]).toBe(500)
    expect(written()).toEqual(before)
  })
})

describe('receiving it', () => {
  it('takes what was not known of a service; one with every price keeps its own', async () => {
    const id = await sent([...FRAME, { procedureId: ROOT, item: 'Cùi giả', units: 1, priceVnd: 70_000 }], { procedureIds: [CROWN, ROOT] })
    const now = [...FRAME.slice(0, 2), line('Ron Attach', 3, 80_000, { addToList: true })]
    expect((await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04', prices: [...now, { procedureId: ROOT, item: 'Cùi giả', units: 1, priceVnd: 1 }] }))[0]).toBe(200)
    expect(await order(id)).toMatchObject({ state: 'Back', notWritten: 0, costVnd: 70_000 + 450_000 + 500_000 + 240_000 })
    expect(await listed()).toMatchObject([{ name: 'Ron Attach' }])
  })
})

describe('putting it right', () => {
  it('another item, number or price: the record book says what it is now', async () => {
    const id = await sent(FRAME)
    expect((await change(id, FRAME))[0]).toBe(200)
    expect(await lines()).toEqual([['Sent', 'Labo An Phú', null]])

    // Only the price, then only the items, for the same money.
    await change(id, [...FRAME.slice(0, 2), line('Ron Attach', 2, 80_000)])
    await change(id, [line('Khung liên kết', 1, 450_000), line('Attach đôi', 2, 250_000), line('Ron Attach', 2, 80_000)])
    expect((await order(id)).trips[0].prices.map((p: { item: string }) => p.item)).toEqual(['Khung liên kết', 'Attach đôi', 'Ron Attach'])
    expect(await lines()).toHaveLength(3)
    expect(await lines()).toEqual(expect.arrayContaining([['CostChanged', 'Labo An Phú', 1_110_000], ['ItemsChanged', '1 Khung liên kết, 2 Attach đôi, 2 Ron Attach', null]]))
    expect(t.row("SELECT was FROM lab_order_event WHERE event = 'ItemsChanged'")).toEqual({ was: '1 Khung liên kết, 2 Attach đơn, 2 Ron Attach' })
  })

  it('fewer items, then none; a service not in it, and a trip that is free, are refused', async () => {
    const id = await sent(FRAME)
    await change(id, [line('Khung liên kết', 1, 450_000)])
    expect(await order(id)).toMatchObject({ costVnd: 450_000, notWritten: 0 })
    await change(id, [line(null, 1, null)])
    expect((await order(id)).trips[0]).toMatchObject({ notWritten: 1, prices: [{ item: null }] })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-02' })
    await t.post(`/lab-orders/${id}/send-again`, { reason: 'LabFault', instructions: 'Sai màu.', sentOn: '2026-09-03', dueOn: '2026-09-08' })
    const before = written()
    expect((await change(id, [line('Cùi giả', 1, 1, { procedureId: ROOT })]))[0]).toBe(404)
    expect(refusal(await change(id, [{ ...line('Khung liên kết', 1, 5), number: 2 }]))).toEqual([422, 'LAB_REDO_FREE', 'prices'])
    expect(written()).toEqual(before)
  })

  it('all of it or none', async () => {
    const id = await sent(FRAME)
    const before = written()
    t.breakWritesTo('lab_trip_price')
    expect((await change(id, [line('Khung liên kết', 1, 9)]))[0]).toBe(500)
    expect(written()).toEqual(before)
  })
})

describe('what was chosen last time', () => {
  const last = async () => (await t.get('/plans/tp-03/lab-prices'))[1].services.find((s: { procedureId: string }) => s.procedureId === CROWN).last
  const fitted = async (prices: object[], sentOn: string) => {
    const id = await sent(prices, { sentOn })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: sentOn })
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: sentOn })
  }

  it('is every item of the latest order that says something, with or without a price', async () => {
    await fitted([line('Răng sứ Titan', 1, 240_000)], '2026-08-20')
    await fitted(FRAME, '2026-08-25')
    await fitted([], '2026-08-28')
    expect(await last()).toEqual([{ labId, sentOn: '2026-08-25', prices: FRAME.map((p) => ({ ...p, procedureId: undefined })) }])
  })
})
