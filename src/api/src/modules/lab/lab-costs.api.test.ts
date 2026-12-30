/** The labos the clinic has, and what each costs over a span of days. The clinic's day is 2026-09-04. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

const costs = async (t: ManagerApi, query = '') => (await t.get(`/labs/costs?${query}`))[1]
const refusal = ([status, body]: [number, { error?: { code: string; field?: string } }]) => [status, body.error?.code, body.error?.field]
const lab = async (t: ManagerApi, name: string): Promise<string> => (await t.post('/labs', { name }))[1].id
/** Sent, received the same day, and sent once more the day after. */
async function twice(t: ManagerApi, labId: string, [planId, item]: [string, string], [first, again]: [string, string], cost: number | null, second: object): Promise<string> {
  const [, { id }] = await t.post('/lab-orders', { planId, procedureIds: [item], labId, sentOn: first, dueOn: first, prices: [{ procedureId: item, priceVnd: cost }] })
  await t.post(`/lab-orders/${id}/receive`, { returnedOn: first })
  expect((await t.post(`/lab-orders/${id}/send-again`, { instructions: 'Làm lại', sentOn: again, dueOn: again, ...second }))[0]).toBe(200)
  return id
}

describe('what the labos cost', () => {
  it('each trip counts on the day it was sent, both ends of the span with it', async () => {
    const t = api()
    const [ap, hs] = [await lab(t, 'Labo An Phú'), await lab(t, 'Labo Hoa Sen')]
    await twice(t, ap, ['tp-03', 'pr-08'], ['2026-07-31', '2026-08-01'], 1_600_000, { reason: 'ClinicFault', prices: [{ procedureId: 'pr-08', priceVnd: 500_000 }] })
    await twice(t, hs, ['tp-02', 'pr-06'], ['2026-08-31', '2026-09-01'], null, { reason: 'LabFault' })

    const august = await costs(t, 'from=2026-08-01&to=2026-08-31')
    expect(august).toMatchObject({ totalVnd: 500_000, notWritten: 1 })
    expect(august.labs).toMatchObject([
      { name: 'Labo An Phú', costVnd: 500_000, notWritten: 0, redone: 0, trips: [{ number: 2, reason: 'ClinicFault', sentOn: '2026-08-01', planId: 'tp-03', items: [{ id: 'pr-08' }] }] },
      { name: 'Labo Hoa Sen', costVnd: 0, notWritten: 1, redone: 0, trips: [{ number: 1, costVnd: 0, notWritten: 1, prices: [{ procedureId: 'pr-06', priceVnd: null }] }] },
    ])
    expect(await costs(t, 'from=2026-09-01')).toMatchObject({ totalVnd: 0, labs: [{ trips: [] }, { redone: 1, trips: [{ reason: 'LabFault' }] }] })
    expect(await costs(t, 'to=2026-07-31')).toMatchObject({ totalVnd: 1_600_000 })
    expect(await costs(t, 'from=&to=')).toMatchObject({ totalVnd: 2_100_000, notWritten: 1 })
  })

  it('what a labo has now does not depend on the span; a cancelled order is in neither', async () => {
    const t = api()
    const ap = await lab(t, 'Labo An Phú')
    const id = await twice(t, ap, ['tp-03', 'pr-08'], ['2026-08-20', '2026-08-21'], 900_000, { reason: 'TryIn' })
    await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-07'], labId: ap, sentOn: '2026-08-22', dueOn: '2026-09-04', prices: [{ procedureId: 'pr-07', priceVnd: 100_000 }] })
    expect((await costs(t, 'from=2020-01-01&to=2020-01-31')).labs).toMatchObject([{ held: 2, late: 1, costVnd: 0, trips: [] }])
    await t.post(`/lab-orders/${id}/cancel`, { reason: 'Ghi nhầm' })
    expect(await costs(t)).toMatchObject({ totalVnd: 100_000, labs: [{ held: 1, late: 0, trips: [{}] }] })
  })

  it('refuses a span that ends before it starts', async () => {
    expect(refusal(await api().get('/labs/costs?from=2026-09-02&to=2026-09-01'))).toEqual([400, 'VALIDATION_FAILED', 'from'])
  })
})

describe('the labos', () => {
  it('one is added, then named again; its orders follow', async () => {
    const t = api()
    const [status, { id }] = await t.post('/labs', { name: 'Labo An Phú', phone: '028 5550 0101' })
    expect(status).toBe(201)
    await t.post('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labId: id, sentOn: '2026-09-01', dueOn: '2026-09-08' })
    expect((await t.post(`/labs/${id}`, { name: 'Labo  an phu', phone: '' }))[0]).toBe(200)
    expect((await t.get('/labs'))[1].labs).toEqual([{ id, name: 'Labo  an phu', phone: null }])
    expect((await t.get('/plans/tp-03/lab-orders'))[1].orders[0].lab.name).toBe('Labo  an phu')
  })

  it('refuses a name another one has, however it is typed, no name, and a labo there is not', async () => {
    const t = api()
    await lab(t, 'Labo An Phú')
    const id = await lab(t, 'Labo Hoa Sen')
    expect(refusal(await t.post('/labs', { name: 'labo an phu' }))).toEqual([409, 'LAB_NAME_TAKEN', 'name'])
    expect(refusal(await t.post(`/labs/${id}`, { name: 'LABO AN PHÚ' }))).toEqual([409, 'LAB_NAME_TAKEN', 'name'])
    expect(refusal(await t.post('/labs', { name: ' ' }))).toEqual([400, 'VALIDATION_FAILED', 'name'])
    expect((await t.post('/labs/nobody', { name: 'Labo khác' }))[0]).toBe(404)
  })
})
