/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** The plan list screen: `GET /desk/plans` searches, counts and pages. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

async function list(t: ManagerApi, query: Record<string, string> = {}): Promise<any> {
  const [status, body] = await t.get(`/desk/plans?${new URLSearchParams(query).toString()}`)
  expect(status).toBe(200)
  return body
}
const ids = (body: any): string[] => body.plans.map((p: any) => p.id)
const newPlan = async (t: ManagerApi, title: string): Promise<string> => (await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title }))[1].id

describe('the plan list', () => {
  it('lists the open plans as /plans words them, with the patient’s phone, and counts every tab', async () => {
    const t = api()
    const [, { plans: all }] = await t.get('/plans')
    const body = await list(t)

    const open = all.filter((p: any) => ['Draft', 'PendingApproval', 'Active'].includes(p.status))
    expect(ids(body).sort()).toEqual(open.map((p: any) => p.id).sort())
    const { patientPhone, matchedService, lane, ...entry } = body.plans.find((p: any) => p.id === 'tp-03')
    expect(entry).toEqual(all.find((p: any) => p.id === 'tp-03'))
    expect([patientPhone, matchedService, lane]).toEqual(['0912000401', null, 'Checkout'])
    expect(body).toMatchObject({ page: 1, perPage: 10, total: open.length })
    const count = (...of: string[]) => all.filter((p: any) => of.includes(p.status)).length
    expect(body.counts).toEqual({ open: open.length, Draft: count('Draft', 'PendingApproval'), Active: count('Active'), Completed: count('Completed'), Cancelled: count('Cancelled') })
  })

  it('finds by patient name without accents, by phone, by plan name and by service', async () => {
    const t = api()
    expect(ids(await list(t, { search: 'pham thi ngoc' }))).toEqual(['tp-03'])
    expect(ids(await list(t, { search: '+84 912 000 401' }))).toEqual(['tp-03'])
    expect(ids(await list(t, { search: 'orthodontic course' }))).toEqual(['tp-02'])

    const crowns = await list(t, { search: 'boc rang su' })
    expect(ids(crowns).sort()).toEqual(['tp-01', 'tp-03'])
    expect(crowns.plans[0].matchedService).toEqual({ name: 'Porcelain Crown', nameVi: 'Bọc răng sứ' })
  })

  it('counts what a search finds in the other tabs too', async () => {
    const t = api()
    const body = await list(t, { search: 'cao voi rang' })
    expect(body).toMatchObject({ plans: [], page: 1, total: 0, counts: { open: 0, Completed: 2 } })
    expect((await list(t, { search: 'cao voi rang', tab: 'Completed' })).plans).toHaveLength(2)
  })

  it('a service the patient declined no longer finds the plan, until the whole plan is cancelled', async () => {
    const t = api()
    const plan = await newPlan(t, 'Second thoughts')
    const [, item] = await t.post(`/plans/${plan}/procedures`, { serviceCategoryId: 'sc-02' })
    await t.post(`/plans/${plan}/procedures`, { serviceCategoryId: 'sc-01' })
    const found = async (tab: string) => ids(await list(t, { search: 'scaling', tab }))
    expect(await found('Draft')).toEqual([plan])

    expect((await t.post(`/procedures/${item.id}/decisions`, { fromStatus: 'Proposed', toStatus: 'Declined', reason: 'Not now', riskExplained: true }))[0]).toBe(201)
    expect(await found('Draft')).toEqual([])
    expect((await t.post(`/plans/${plan}/cancel`, { reason: 'Moved away' }))[0]).toBe(200)
    expect(await found('Cancelled')).toEqual([plan])
  })

  it('sends ten at a time, every plan once, and the last page when asked for one past it', async () => {
    const t = api()
    for (let i = 0; i < 21; i += 1) await newPlan(t, `Paged ${String(i)}`)
    const pages = [await list(t, { search: 'paged' }), await list(t, { search: 'paged', page: '2' }), await list(t, { search: 'paged', page: '3' })]
    expect(pages.map((p) => [p.page, p.plans.length, p.total])).toEqual([[1, 10, 21], [2, 10, 21], [3, 1, 21]])
    expect(new Set(pages.flatMap(ids)).size).toBe(21)
    expect(await list(t, { search: 'paged', page: '9' })).toEqual(pages[2])
  })

  it('waiting for the patient comes before in treatment', async () => {
    const t = api()
    await newPlan(t, 'Just written')
    const order = (await list(t)).plans.map((p: any) => p.status)
    expect(order).toEqual([...order].sort((a, b) => ['Draft', 'PendingApproval', 'Active'].indexOf(a) - ['Draft', 'PendingApproval', 'Active'].indexOf(b)))
    expect(order[0]).toBe('Draft')
  })

  it.each([['page=0', 'page'], ['page=x', 'page'], ['tab=Everything', 'tab'], ['here=maybe', 'here'], [`search=${'a'.repeat(101)}`, 'search']])('400 for %s', async (query, field) => {
    const [status, body] = await api().get(`/desk/plans?${query}`)
    expect([status, body.error.code, body.error.field]).toEqual([400, 'VALIDATION_FAILED', field])
  })
})

/** In the seed: u-pat04 waits and has only a finished plan, u-pat02 is in the chair, u-pat03 at the desk. */
describe('the plans of who is in the clinic', () => {
  it('has them in the order of Hôm nay, one patient’s plans together, and says who has no open plan', async () => {
    const t = api()
    const second = (await t.post('/plans', { personId: 'u-pat03', doctorId: 'st-doc01', title: 'Written at the desk' }))[1].id
    const body = await list(t, { here: 'true' })
    expect(body.plans.map((p: any) => [p.id, p.lane])).toEqual([['tp-02', 'InChair'], [second, 'Checkout'], ['tp-03', 'Checkout']])
    expect(body).toMatchObject({ total: 3, inClinic: 3, counts: { open: 3, Draft: 1, Active: 2, Completed: 1, Cancelled: 0 } })
    expect(body.hereWithoutPlan).toEqual([{ personId: 'u-pat04', fullName: 'Lý Văn Hùng', phone: '0912000501', lane: 'Waiting', ended: { Completed: 1, Cancelled: 0 } }])
  })

  it('names a new patient who has no plan at all, but not in another tab or a search', async () => {
    const t = api()
    const { id: personId } = (await t.post('/patients', { fullName: 'Mới Đến', phone: '0908111222' }))[1]
    await t.post('/visits', { personId, reason: 'Toothache' })
    const names = async (query: Record<string, string>) => (await list(t, query)).hereWithoutPlan.map((p: any) => [p.fullName, p.ended.Completed])
    expect(await names({ here: 'true' })).toEqual([['Lý Văn Hùng', 1], ['Mới Đến', 0]])
    expect(await names({ here: 'true', tab: 'Completed' })).toEqual([])
    expect(await names({ here: 'true', search: 'moi den' })).toEqual([])
    expect(await names({})).toEqual([])
  })

  it('searches among them, and without the filter still says who is here', async () => {
    const t = api()
    expect(await list(t, { here: 'true', search: 'implant' })).toMatchObject({ total: 0, inClinic: 3, counts: { open: 0 } })
    const everyone = await list(t)
    expect(Object.fromEntries(everyone.plans.map((p: any) => [p.id, p.lane]))).toEqual({ 'tp-01': null, 'tp-02': 'InChair', 'tp-03': 'Checkout' })
    expect(everyone.inClinic).toBe(3)
  })

  it('a finished visit leaves it', async () => {
    const t = api()
    expect((await t.post('/visits/v-06/finish'))[0]).toBe(200)
    expect(await list(t, { here: 'true' })).toMatchObject({ plans: [{ id: 'tp-02' }], total: 1, inClinic: 2 })
    expect((await list(t)).plans.find((p: any) => p.id === 'tp-03').lane).toBeNull()
  })
})

describe('what a plan is worth', () => {
  const worth = async (t: ManagerApi) => {
    const [, plan] = await t.get('/plans/tp-05')
    return [plan.valueVnd, plan.procedures.map((p: any) => [p.priceVnd, p.vatAddedVnd])]
  }

  it('has the VAT an invoice from before put on top, until that is credited', async () => {
    const t = api()
    // inv-04: whitening at 3.000.000 with 270.000 VAT on top, and a scaling without VAT.
    expect(await worth(t)).toEqual([3_770_000, [[3_000_000, 270_000], [500_000, 0]]])
    expect((await t.get('/plans'))[1].plans.find((p: any) => p.id === 'tp-05').valueVnd).toBe(3_770_000)

    expect((await t.post('/invoices/inv-04/credits', { lineId: 'il-05', reason: 'Charged by mistake' }))[0]).toBe(201)
    expect(await worth(t)).toEqual([3_500_000, [[3_000_000, 0], [500_000, 0]]])
  })
})
