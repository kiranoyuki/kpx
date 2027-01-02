/** "Bảng giá labo": what each labo makes and asks for it, and taking a labo off the list. The clinic's day is 2026-09-04. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const TITAN = { name: 'Răng sứ Titan', unit: 'răng', priceVnd: 240_000, note: 'Hợp kim Titan' }
const lab = async (t: ManagerApi, name: string): Promise<string> => (await t.post('/labs', { name }))[1].id
const lists = async (t: ManagerApi) => (await t.get('/labs/products'))[1].labs
const add = async (t: ManagerApi, labId: string, more: object = {}): Promise<string> => {
  const [status, made] = await t.post(`/labs/${labId}/products`, { ...TITAN, ...more })
  expect([status, made]).toEqual([201, { id: expect.any(String) as string }])
  return made.id
}
const takeOff = (t: ManagerApi, ...productIds: string[]) => t.post('/lab-products/remove', { productIds })
const names = async (t: ManagerApi, labId: string) => (await lists(t)).find((l: { id: string }) => l.id === labId).products.map((p: { name: string }) => p.name)
const written = (t: ManagerApi) => ['lab', 'lab_product', 'lab_order', 'lab_trip_price'].map((table) => t.rows(`SELECT * FROM ${table}`))
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
const send = (t: ManagerApi, more: object) => t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], sentOn: '2026-09-01', dueOn: '2026-09-08', ...more })

describe("a labo's own list", () => {
  it('starts empty, and each labo has its own, in the order it was typed', async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    expect(await lists(t)).toEqual([{ id: ap, name: 'Labo An Phú', phone: null, open: 0, products: [] }, { id: hs, name: 'Labo Hoa Sen', phone: null, open: 0, products: [] }])
    const id = await add(t, ap)
    await add(t, ap, { name: 'Attach đơn', unit: '', priceVnd: null, note: '' })
    await add(t, hs, { priceVnd: 200_000 })
    expect((await lists(t)).map((l: { products: object[] }) => l.products)).toEqual([
      [{ id, ...TITAN }, { id: expect.any(String), name: 'Attach đơn', unit: null, priceVnd: null, note: null }],
      [{ id: expect.any(String), ...TITAN, priceVnd: 200_000 }],
    ])
  })

  it('a line is changed, and can keep its own name; 0 is a price, empty is not written yet', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    const id = await add(t, ap)
    expect((await t.post(`/lab-products/${id}`, { ...TITAN, name: 'RĂNG SỨ TITAN', priceVnd: 0 }))[0]).toBe(200)
    expect((await lists(t))[0].products).toMatchObject([{ id, name: 'RĂNG SỨ TITAN', priceVnd: 0 }])
    await t.post(`/lab-products/${id}`, { name: 'Răng sứ Titan' })
    expect((await lists(t))[0].products).toEqual([{ id, name: 'Răng sứ Titan', unit: null, priceVnd: null, note: null }])
  })

  it('refuses a name it has, however it is typed, no name, a price below 0, and a labo or line there is not', async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    await add(t, ap)
    const other = await add(t, ap, { name: 'Veneer sứ' })
    const before = written(t)
    expect(refusal(await t.post(`/labs/${ap}/products`, { ...TITAN, name: 'rang  su titan' }))).toEqual([409, 'LAB_PRODUCT_NAME_TAKEN', 'name'])
    expect(refusal(await t.post(`/lab-products/${other}`, { ...TITAN }))).toEqual([409, 'LAB_PRODUCT_NAME_TAKEN', 'name'])
    expect(refusal(await t.post(`/labs/${ap}/products`, { ...TITAN, name: ' ' }))).toEqual([400, 'VALIDATION_FAILED', 'name'])
    expect(refusal(await t.post(`/labs/${ap}/products`, { ...TITAN, name: 'x', priceVnd: -1 }))).toEqual([400, 'VALIDATION_FAILED', 'priceVnd'])
    expect((await t.post('/labs/nobody/products', TITAN))[0]).toBe(404)
    expect((await t.post('/lab-products/nothing', TITAN))[0]).toBe(404)
    expect(written(t)).toEqual(before)
    await add(t, hs)
  })

  it('a line taken off is gone from the list, and comes back in its place', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    const id = await add(t, ap)
    await add(t, ap, { name: 'Veneer sứ' })
    expect(await takeOff(t, id)).toEqual([200, { removed: 1 }])
    expect(await names(t, ap)).toEqual(['Veneer sứ'])
    expect((await takeOff(t, id))[0]).toBe(404)
    expect((await t.post(`/lab-products/${id}`, TITAN))[0]).toBe(404)
    expect((await t.post(`/lab-products/${id}/restore`))[0]).toBe(200)
    expect(await names(t, ap)).toEqual(['Răng sứ Titan', 'Veneer sứ'])
    // Typed again meanwhile: there are not to be two.
    await takeOff(t, id)
    await add(t, ap)
    expect(refusal(await t.post(`/lab-products/${id}/restore`))).toEqual([409, 'LAB_PRODUCT_NAME_TAKEN', 'name'])
    expect((await t.post('/lab-products/nothing/restore'))[0]).toBe(404)
  })

  it("copies another labo's list, and leaves what it has as it is", async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    await add(t, ap)
    await add(t, ap, { name: 'Veneer sứ', priceVnd: null })
    await takeOff(t, await add(t, ap, { name: 'Khay cá nhân' }))
    await add(t, hs, { name: 'răng sứ titan', priceVnd: 1 })
    expect(await t.post(`/labs/${hs}/products/copy`, { fromLabId: ap })).toEqual([200, { added: [expect.any(String)] }])
    expect((await lists(t))[1].products).toMatchObject([{ name: 'răng sứ titan', priceVnd: 1 }, { name: 'Veneer sứ', unit: 'răng', priceVnd: null, note: 'Hợp kim Titan' }])
    expect(await names(t, ap)).toEqual(['Răng sứ Titan', 'Veneer sứ'])
    expect((await t.post(`/labs/${hs}/products/copy`, { fromLabId: ap }))[1]).toEqual({ added: [] })
    expect((await t.post(`/labs/${hs}/products/copy`, { fromLabId: 'nobody' }))[0]).toBe(404)
    expect((await t.post('/labs/nobody/products/copy', { fromLabId: ap }))[0]).toBe(404)
  })

  it('what a copy brought is taken off at once, all of it or none', async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    await add(t, ap)
    await add(t, ap, { name: 'Veneer sứ' })
    const [, { added }] = await t.post(`/labs/${hs}/products/copy`, { fromLabId: ap })
    const before = written(t)
    expect((await takeOff(t, ...added, 'nothing'))[0]).toBe(404)
    expect(written(t)).toEqual(before)
    expect((await takeOff(t, ...added))[0]).toBe(200)
    expect([await names(t, hs), await names(t, ap)]).toEqual([[], ['Răng sứ Titan', 'Veneer sứ']])
  })

  it('all of a copy or none', async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    await add(t, ap)
    await add(t, ap, { name: 'Veneer sứ' })
    const before = written(t)
    t.db.sqlite.exec("CREATE TEMP TRIGGER break_second BEFORE INSERT ON lab_product WHEN NEW.name = 'Veneer sứ' BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect((await t.post(`/labs/${hs}/products/copy`, { fromLabId: ap }))[0]).toBe(500)
    expect(written(t)).toEqual(before)
  })
})

describe('taking a labo off the list', () => {
  it('not while work is open there, and says how much is', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    const [, { id }] = await send(t, { labId: ap })
    expect((await lists(t))[0].open).toBe(1)
    const before = written(t)
    expect(refusal(await t.del(`/labs/${ap}`))).toEqual([409, 'LAB_HAS_OPEN_WORK', undefined])
    // Back from the labo, and not fitted yet: still open.
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' })
    expect(refusal(await t.del(`/labs/${ap}`))).toEqual([409, 'LAB_HAS_OPEN_WORK', undefined])
    expect(written(t)).toEqual(before)
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-04' })
    expect((await lists(t))[0].open).toBe(0)
    expect(await t.del(`/labs/${ap}`)).toEqual([200, { id: ap }])
  })

  it('leaves its orders and what it cost as they were, and its name free', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    await add(t, ap)
    const [, { id }] = await send(t, { labId: ap, prices: [{ procedureId: 'pr-08', priceVnd: 800_000 }] })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' })
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-04' })
    await t.del(`/labs/${ap}`)

    expect((await t.get('/labs'))[1].labs).toEqual([])
    expect(await lists(t)).toEqual([])
    expect((await t.get('/plans/tp-03/lab-orders'))[1].orders).toMatchObject([{ lab: { id: ap, name: 'Labo An Phú' }, costVnd: 800_000 }])
    expect((await t.get('/labs/costs'))[1]).toMatchObject({ totalVnd: 800_000, labs: [{ id: ap, removed: true, costVnd: 800_000 }] })
    // Nothing went there in that span, so it has no row.
    expect((await t.get('/labs/costs?from=2026-09-02'))[1].labs).toEqual([])
    for (const answer of [await t.del(`/labs/${ap}`), await t.post(`/labs/${ap}`, { name: 'x' }), await t.post(`/labs/${ap}/products`, TITAN)]) expect(answer[0]).toBe(404)
    const again = await lab(t, 'Labo An Phú')
    expect(await lists(t)).toMatchObject([{ id: again, products: [] }])
  })

  it('can be undone, with its list, unless a new one has its name', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    await add(t, ap)
    await t.del(`/labs/${ap}`)
    expect(await t.post(`/labs/${ap}/restore`)).toEqual([200, { id: ap }])
    expect(await names(t, ap)).toEqual(['Răng sứ Titan'])
    expect((await t.post(`/labs/${ap}/restore`))[0]).toBe(404)
    await t.del(`/labs/${ap}`)
    await lab(t, 'labo an phu')
    expect(refusal(await t.post(`/labs/${ap}/restore`))).toEqual([409, 'LAB_NAME_TAKEN', 'name'])
  })

  it('takes no more work, old or new; an order of its own can still be put right', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    const [, { id }] = await send(t, { labId: ap })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-02' })
    await t.post(`/lab-orders/${id}/fit`, { fittedOn: '2026-09-02' })
    await t.del(`/labs/${ap}`)
    const other = await lab(t, 'Labo Hoa Sen')
    const before = written(t)
    expect(refusal(await send(t, { procedureIds: ['pr-07'], labId: ap }))).toEqual([409, 'LAB_REMOVED', 'labId'])
    const again = { reason: 'LabFault', instructions: 'Vỡ sứ.', sentOn: '2026-09-03', dueOn: '2026-09-08' }
    expect(refusal(await t.post(`/lab-orders/${id}/send-again`, again))).toEqual([409, 'LAB_REMOVED', undefined])
    expect(written(t)).toEqual(before)

    expect((await t.post(`/lab-orders/${id}/change`, { labId: ap, shade: 'A3', dueOn: '2026-09-08' }))[0]).toBe(200)
    expect((await t.post(`/lab-orders/${id}/change`, { labId: other, shade: 'A3', dueOn: '2026-09-08' }))[0]).toBe(200)
    expect(refusal(await t.post(`/lab-orders/${id}/change`, { labId: ap, shade: 'A3', dueOn: '2026-09-08' }))).toEqual([409, 'LAB_REMOVED', 'labId'])
    expect((await t.post(`/lab-orders/${id}/send-again`, again))[0]).toBe(200)
  })
})
