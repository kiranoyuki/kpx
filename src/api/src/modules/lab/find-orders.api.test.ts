/** The page "Labo" and the number beside it in the menu. The clinic's day is 2026-09-04. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

/** Open services in the seed: a crown and a root filling of one patient (tp-03), and one service each of two others (tp-01, tp-02). */
async function send(t: ManagerApi, planId: string, item: string, dueOn: string, more: object = { labName: 'Labo An Phú' }): Promise<string> {
  const [status, made] = await t.post('/lab-orders', { planId, procedureIds: [item], sentOn: '2026-08-20', dueOn, ...more })
  expect(status).toBe(201)
  return made.id
}
const list = async (t: ManagerApi, query = '') => (await t.get(`/lab-orders?${query}`))[1]
const ids = (page: { orders: Array<{ id: string }> }) => page.orders.map((o) => o.id)

describe('the orders that are open', () => {
  it('all of them, the earliest day first, with how many are late; the menu says the same', async () => {
    const t = api()
    const later = await send(t, 'tp-03', 'pr-07', '2026-09-20')
    const labId = t.row('SELECT id FROM lab').id
    const late = await send(t, 'tp-03', 'pr-08', '2026-09-01', { labId })
    const back = await send(t, 'tp-02', 'pr-06', '2026-08-25', { labId })
    await t.post(`/lab-orders/${back}/receive`, { returnedOn: '2026-08-25' })
    const page = await list(t)
    expect(ids(page)).toEqual([back, late, later])
    expect(page).toMatchObject({ total: 3, counts: { open: 3, done: 0 }, open: 3, late: 1 })
    expect((await t.get('/desk/badges'))[1].lateLabOrders).toBe(1)
  })

  it('found by patient, phone, service or plan, without accents, and by labo', async () => {
    const t = api()
    const crown = await send(t, 'tp-03', 'pr-08', '2026-09-20')
    const other = await send(t, 'tp-02', 'pr-06', '2026-09-20', { labName: 'Labo Hoa Sen' })
    const who = t.row(`SELECT u.full_name AS name, u.phone, p.title FROM treatment_plan p JOIN patient_profile pp ON pp.id = p.patient_id JOIN app_user u ON u.id = pp.user_id WHERE p.id = 'tp-03'`)
    const bare = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
    for (const search of [bare(who.name), who.phone, bare(who.title)]) expect(ids(await list(t, `search=${encodeURIComponent(search)}`))).toEqual([crown])
    const service = t.row("SELECT sc.name FROM treatment_procedure pr JOIN service_category sc ON sc.id = pr.service_category_id WHERE pr.id = 'pr-06'").name
    expect(ids(await list(t, `search=${encodeURIComponent(service)}`))).toContain(other)
    const page = await list(t, `labId=${t.row("SELECT id FROM lab WHERE name = 'Labo Hoa Sen'").id}`)
    expect(ids(page)).toEqual([other])
    // The heading counts them all, whatever is looked for.
    expect(page).toMatchObject({ counts: { open: 1 }, open: 2 })
    expect(await list(t, 'search=zzz')).toMatchObject({ orders: [], total: 0, open: 2 })
  })
})

describe('the orders that are done', () => {
  it('the last one first, 20 to a page', async () => {
    const t = api()
    for (let n = 1; n <= 21; n += 1) {
      const id = await send(t, 'tp-03', 'pr-08', '2026-08-21', n === 1 ? {labName: 'Labo An Phú'} : { labId: t.row('SELECT id FROM lab').id })
      await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-08-21' })
      await t.post(`/lab-orders/${id}/fit`, { fittedOn: n === 5 ? '2026-09-01' : '2026-08-21' })
    }
    const gone = await send(t, 'tp-03', 'pr-08', '2026-08-21', { labId: t.row('SELECT id FROM lab').id })
    await t.post(`/lab-orders/${gone}/cancel`, { reason: 'Ghi nhầm' })
    const first = await list(t, 'show=done')
    expect(first).toMatchObject({ page: 1, perPage: 20, total: 22, counts: { open: 0, done: 22 }, open: 0, late: 0 })
    expect(first.orders).toHaveLength(20)
    expect(first.orders[0]).toMatchObject({ id: gone, state: 'Cancelled' })
    expect(first.orders[1]).toMatchObject({ state: 'Fitted', fittedOn: '2026-09-01' })
    expect((await list(t, 'show=done&page=9'))).toMatchObject({ page: 2, orders: [{}, {}] })
  })
})

describe('when the patient comes next', () => {
  /** A booking of tp-03's patient, for one service or for none. */
  const book = (t: ManagerApi, id: string, at: string, procedureId?: string) => {
    t.db.sqlite.prepare(`INSERT INTO appointment (id, person_id, doctor_id, scheduled_at, type, created_by) SELECT ?, pp.user_id, p.doctor_id, ?, 'Procedure', 'u-mgr01' FROM treatment_plan p JOIN patient_profile pp ON pp.id = p.patient_id WHERE p.id = 'tp-03'`).run(id, at)
    if (procedureId !== undefined) t.db.sqlite.prepare('INSERT INTO appointment_procedure VALUES (?, ?)').run(id, procedureId)
  }
  const clear = (t: ManagerApi) => t.db.sqlite.prepare("UPDATE appointment SET status = 'Cancelled' WHERE status IN ('Scheduled', 'Confirmed')").run()
  const next = async (t: ManagerApi) => { const [o] = (await list(t)).orders; return [o.nextVisit, o.missesVisit] }

  it.each([
    ['due the day before', '2026-09-09', false],
    ['due that day', '2026-09-10', true],
    ['late already', '2026-09-01', true],
  ])('%s', async (_what, dueOn, misses) => {
    const t = api()
    clear(t)
    await send(t, 'tp-03', 'pr-08', dueOn)
    expect(await next(t)).toEqual([null, false])
    book(t, 'a-1', '2026-09-10T09:00')
    expect(await next(t)).toEqual(['2026-09-10T09:00', misses])
  })

  it('not a booking for another service, nor one that is over; and nothing to miss once it is back', async () => {
    const t = api()
    clear(t)
    const id = await send(t, 'tp-03', 'pr-08', '2026-09-20')
    book(t, 'a-0', '2026-09-03T09:00')
    book(t, 'a-1', '2026-09-08T09:00', 'pr-07')
    expect(await next(t)).toEqual([null, false])
    book(t, 'a-2', '2026-09-12T09:00', 'pr-08')
    expect(await next(t)).toEqual(['2026-09-12T09:00', true])
    expect((await list(t)).orders[0].nextVisitId).toBe('a-2')
    // What a new order is held against: every visit ahead, with what it was booked for.
    const person = t.row("SELECT pp.user_id AS id FROM treatment_plan p JOIN patient_profile pp ON pp.id = p.patient_id WHERE p.id = 'tp-03'").id
    expect((await t.get(`/patients/${person}/lab-orders`))[1]).toMatchObject({ visits: [{ at: '2026-09-08T09:00', procedureId: 'pr-07' }, { at: '2026-09-12T09:00', procedureId: 'pr-08' }] })
    await t.post(`/lab-orders/${id}/receive`, { returnedOn: '2026-09-04' })
    expect(await next(t)).toEqual(['2026-09-12T09:00', false])
  })
})

it("a patient's own orders, from every plan of theirs, those still open first", async () => {
  const t = api()
  const done = await send(t, 'tp-03', 'pr-08', '2026-08-25')
  await t.post(`/lab-orders/${done}/receive`, { returnedOn: '2026-08-25' })
  await t.post(`/lab-orders/${done}/fit`, { fittedOn: '2026-08-26' })
  const labId = t.row('SELECT id FROM lab').id
  const open = await send(t, 'tp-03', 'pr-07', '2026-09-20', { labId })
  await send(t, 'tp-02', 'pr-06', '2026-09-20', { labId })
  const person = t.row("SELECT pp.user_id AS id FROM treatment_plan p JOIN patient_profile pp ON pp.id = p.patient_id WHERE p.id = 'tp-03'").id
  expect(ids((await t.get(`/patients/${person}/lab-orders`))[1])).toEqual([open, done])
})
