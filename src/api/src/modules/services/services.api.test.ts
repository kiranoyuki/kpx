/**
 * "Bảng giá" over the whole app: what the manager types is what a plan shows,
 * an invoice charges and a patient does not see. The test clock is 2026-09-04.
 */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import { waitlistPublicRoutes } from '../waitlist/waitlist.routes.js'

const api = useManagerApi()
const TODAY = '2026-09-04'

const save = (t: ManagerApi, prices: Record<string, number>, effectiveFrom = TODAY) =>
  t.post('/prices', { effectiveFrom, prices: Object.entries(prices).map(([serviceId, unitPriceVnd]) => ({ serviceId, unitPriceVnd })) })
const listed = async (t: ManagerApi, id: string) => (await t.get('/prices'))[1].services.find((s: { id: string }) => s.id === id)
const rows = (t: ManagerApi, id: string) => t.rows('SELECT unit_price, effective_from, set_by, set_at FROM price_list WHERE service_category_id = ? ORDER BY rowid', id)

describe('GET /prices', () => {
  it('lists the clinic’s own services: Khám và tư vấn with its price, the others waiting for one', async () => {
    const t = api()
    const [status, list] = await t.get('/prices')
    expect([status, list.today, list.groups.length, list.services.length]).toEqual([200, TODAY, 13, 295])
    expect(list.services[0]).toEqual({
      id: 'sc-01', code: null, name: 'Khám và tư vấn', group: 'Exam', toothScope: 'None', vatRate: 10, unitPriceVnd: 200_000, next: null, hasHistory: true,
      leaves: null, isSpecial: false, isActive: true, isUsed: true, isAdded: false, onPatientSite: true,
    })
    expect(await listed(t, 'dv00049')).toMatchObject({ code: 'DV00049', group: 'Perio', toothScope: 'FullMouth', unitPriceVnd: null, next: null, hasHistory: false })
    // The two the clinic no longer makes are there as stopped; KPX's retired examples are not.
    expect(list.services.filter((s: { isActive: boolean }) => !s.isActive).map((s: { code: string }) => s.code)).toEqual(['DV00132', 'SV000326'])
    expect(await listed(t, 'sc-06')).toBeUndefined()
    expect(list.leaves).toContainEqual({ code: 'FilledHere', name: 'Đã trám ở PK' })
  })
})

describe('POST /prices', () => {
  it('saves many at once; a price counts today, with who set it and when', async () => {
    const t = api()
    expect(await t.post('/prices', { prices: [{ serviceId: 'dv00049', unitPriceVnd: 300_000 }, { serviceId: 'dv00062', unitPriceVnd: 400_000 }] })).toEqual([201, { saved: 2 }])
    expect(await listed(t, 'dv00049')).toMatchObject({ unitPriceVnd: 300_000, hasHistory: true })
    expect(rows(t, 'dv00062')).toEqual([{ unit_price: 400_000, effective_from: TODAY, set_by: 'u-mgr01', set_at: '2026-09-04T10:00:00.000Z' }])
  })

  it('pressing twice saves once, and a price that is already so writes nothing', async () => {
    const t = api()
    await save(t, { dv00049: 300_000 })
    expect(await save(t, { dv00049: 300_000, 'sc-01': 200_000 })).toEqual([201, { saved: 0 }])
    expect(rows(t, 'dv00049')).toHaveLength(1)
  })

  it('a price typed wrong is put right the same day, and both are kept', async () => {
    const t = api({ clock: { now: () => { at += 1000; return new Date(at).toISOString() as never } } })
    let at = Date.parse('2026-09-04T02:00:00Z')
    await save(t, { dv00049: 30_000 })
    await save(t, { dv00049: 300_000 })
    expect((await listed(t, 'dv00049')).unitPriceVnd).toBe(300_000)
    expect((await t.get('/services/dv00049/prices'))[1].prices).toMatchObject([
      { unitPriceVnd: 300_000, from: TODAY, setBy: 'Nguyễn Thị Hương', state: 'Current' },
      { unitPriceVnd: 30_000, from: TODAY, state: 'Corrected' },
    ])
  })

  it('a price for later waits for its day, and can be taken back', async () => {
    const t = api({ clock: { now: () => { at += 1000; return new Date(at).toISOString() as never } } })
    let at = Date.parse('2026-09-04T02:00:00Z')
    await save(t, { dv00049: 300_000 })
    await save(t, { dv00049: 350_000 }, '2027-01-01')
    expect(await listed(t, 'dv00049')).toMatchObject({ unitPriceVnd: 300_000, next: { unitPriceVnd: 350_000, from: '2027-01-01' } })

    const takeBack = (from: string) => t.post('/services/dv00049/prices/take-back', { from })
    expect((await takeBack('2027-01-01'))[0]).toBe(201)
    expect(await listed(t, 'dv00049')).toMatchObject({ unitPriceVnd: 300_000, next: null })
    expect((await t.get('/services/dv00049/prices'))[1].prices.map((p: { state: string }) => p.state)).toEqual(['TakenBack', 'Current'])
    expect((await takeBack('2027-01-01'))[0]).toBe(404)
    expect((await takeBack(TODAY))[1].error).toMatchObject({ code: 'PRICE_IN_FORCE', field: 'from' })

    // The day it was to start, the price is the one set in the meantime.
    await save(t, { dv00049: 320_000 })
    at = Date.parse('2027-01-01T02:00:00Z')
    expect(await listed(t, 'dv00049')).toMatchObject({ unitPriceVnd: 320_000, next: null })
  })

  it('what patients see skips a price that was taken back, as everything else does', () => {
    const t = api()
    const from = () => t.rows("SELECT unit_price FROM v_current_price WHERE service_category_id = 'sc-01'")
    const type = (id: string, amount: number, setAt: string, takenBack: 0 | 1 = 0) => t.db.sqlite.exec(
      `INSERT INTO price_list (id, service_category_id, unit_price, effective_from, set_by, set_at, taken_back) VALUES ('${id}', 'sc-01', ${String(amount)}, '2026-06-01', 'u-mgr01', '${setAt}', ${String(takenBack)})`)
    const before = from()
    type('p-1', 250_000, '2026-05-01T02:00:00.000Z')
    expect(from()).toEqual([{ unit_price: 250_000 }])
    type('p-2', 250_000, '2026-05-02T02:00:00.000Z', 1)
    expect(from()).toEqual(before)
    type('p-3', 260_000, '2026-05-03T02:00:00.000Z')
    expect(from()).toEqual([{ unit_price: 260_000 }])
  })

  it('is refused before today, for a service there is not, or twice for one service', async () => {
    const t = api()
    expect((await save(t, { dv00049: 1 }, '2026-09-03'))[1].error).toMatchObject({ code: 'PRICE_DATE_PAST', field: 'effectiveFrom' })
    expect((await save(t, { dv00049: 1, nobody: 2 }))[1].error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'prices.1.serviceId' })
    const twice = { effectiveFrom: TODAY, prices: [{ serviceId: 'dv00049', unitPriceVnd: 1 }, { serviceId: 'dv00049', unitPriceVnd: 2 }] }
    expect((await t.post('/prices', twice))[1].error).toMatchObject({ code: 'VALIDATION_FAILED', field: 'prices' })
    for (const unitPriceVnd of [-1, 1.5, 10_000_000_000]) expect((await save(t, { dv00049: unitPriceVnd }))[0]).toBe(400)
    expect(rows(t, 'dv00049')).toEqual([])
  })

  it('rolls back: when the last of several cannot be written none is', async () => {
    const t = api()
    t.db.sqlite.exec("CREATE TEMP TRIGGER broken BEFORE INSERT ON price_list WHEN NEW.service_category_id = 'dv00063' BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect((await save(t, { dv00062: 400_000, dv00063: 500_000 }))[0]).toBe(500)
    expect(rows(t, 'dv00062')).toEqual([])
  })
})

describe('what a saved price does', () => {
  it('it counts for a service already planned, until that is on an invoice', async () => {
    const t = api()
    const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Vôi răng', paymentMode: 'Upfront' })
    const [, item] = await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'dv00049' })
    await t.post(`/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
    const priceOfItem = async () => (await t.get(`/plans/${plan.id}`))[1].procedures[0].priceVnd
    expect(await priceOfItem()).toBeNull()
    expect((await t.post(`/plans/${plan.id}/bill`, {}, 'early'))[1].error.code).toBe('LINE_PRICE_NOT_SET')

    await save(t, { dv00049: 300_000 })
    expect(await priceOfItem()).toBe(300_000)
    expect((await t.get('/planning-options'))[1].services.find((s: { id: string }) => s.id === 'dv00049').unitPriceVnd).toBe(300_000)
    const [billed, invoice] = await t.post(`/plans/${plan.id}/bill`, {}, 'bill')
    expect([billed, invoice.totalVnd]).toEqual([201, 300_000])

    await t.db.sqlite.exec("UPDATE price_list SET effective_from = '2026-09-01' WHERE service_category_id = 'dv00049'")
    await save(t, { dv00049: 500_000 })
    expect((await listed(t, 'dv00049')).unitPriceVnd).toBe(500_000)
    expect(await priceOfItem()).toBe(300_000)
  })

  it('patients still see and ask for Khám và tư vấn only', async () => {
    const t = api({ routes: { public: [waitlistPublicRoutes] } })
    await save(t, { dv00049: 300_000, 'sc-01': 250_000 })
    const services = (await t.inject({ method: 'GET', url: '/api/public/services' })).json().services
    expect(services.map((s: { id: string; fromPriceVnd: number }) => s.id)).toEqual(['sc-01'])
    const ask = (serviceCategoryId: string) => t.inject({
      method: 'POST', url: '/api/public/booking-requests',
      payload: { fullName: 'Trương Gia Hân', phone: '0903 555 123', preferredDate: '2026-09-09', preferredPeriod: 'Afternoon', serviceCategoryId },
    })
    expect((await ask('dv00049')).json().error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'serviceCategoryId' })
    expect((await ask('sc-01')).statusCode).toBe(201)
  })
})

it('GET /services/:id/prices is a 404 for a service there is not', async () => {
  expect((await api().get('/services/nobody/prices'))[0]).toBe(404)
})
