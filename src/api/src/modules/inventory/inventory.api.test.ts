/**
 * Stock through the real router (slice S15): the stock list as the seed
 * leaves it on the test clock (2026-09-04), and receiving a delivery.
 * Codes and fields only (§8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import type { Stock } from './get-stock.js'
import { inventoryRoutes } from './inventory.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [inventoryRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})

const stock = async (t: TestApi): Promise<Stock> => (await t.inject({ method: 'GET', url: '/api/clinic/inventory', as: 'u-mgr01' })).json()
const itemOf = (s: Stock, id: string) => s.items.find((i) => i.id === id)

describe('GET /inventory', () => {
  it('on hand against the reorder threshold; lots in FEFO order with how near each is to expiry', async () => {
    const s = await stock(api())

    expect(s.today).toBe('2026-09-04')
    expect(itemOf(s, 'it-comp-a2')).toMatchObject({
      onHand: 28, reorderAt: 5, state: 'Ok',
      lots: [
        { id: 'b-a2-old', lotNumber: 'CA2-2405', remaining: 8, state: 'Ok', pickNext: true },
        { id: 'b-a2-new', lotNumber: 'CA2-2508', remaining: 20, state: 'Ok', pickNext: false },
      ],
    })
    // The written-off lot holds nothing and is gone; the next one expires within thirty days.
    expect(itemOf(s, 'it-lido')?.lots.map((l) => [l.id, l.state, l.pickNext])).toEqual([
      ['b-lido-s', 'ExpiringSoon', true],
      ['b-lido-n', 'Ok', false],
    ])
    expect([itemOf(s, 'it-fixture')?.state, itemOf(s, 'it-zir')?.state]).toEqual(['Low', 'Out'])
  })
})

describe('POST /inventory-items', () => {
  const add = (t: TestApi, payload: Record<string, unknown>) => t.inject({ method: 'POST', url: '/api/clinic/inventory-items', as: 'u-mgr01', payload })
  const gloves = { name: 'Găng tay nitrile M', unit: 'hộp', reorderAt: 3 }
  const firstLot = { lotNumber: 'GT-01', expiryDate: '2028-01-31', quantity: 12, unitCostVnd: 95000 }

  it('a new item is on the list with nothing on hand, and takes a delivery like any other', async () => {
    const t = api()
    const r = await add(t, gloves)
    expect([r.statusCode, r.json().onHand]).toEqual([201, 0])
    const { id } = r.json() as { id: string }
    expect(itemOf(await stock(t), id)).toMatchObject({ name: 'Găng tay nitrile M', unit: 'hộp', category: 'Consumable', onHand: 0, reorderAt: 3, state: 'Out', lots: [] })

    const received = await t.inject({ method: 'POST', url: `/api/clinic/inventory-items/${id}/batches`, as: 'u-mgr01', payload: firstLot })
    expect([received.statusCode, received.json().onHand]).toEqual([201, 12])
  })

  it('with its first lot it is in stock at once', async () => {
    const t = api()
    const r = await add(t, { ...gloves, firstLot, doneBy: 'u-ast01' })
    expect([r.statusCode, r.json().onHand]).toEqual([201, 12])
    expect(itemOf(await stock(t), (r.json() as { id: string }).id)).toMatchObject({ onHand: 12, state: 'Ok', lots: [{ lotNumber: 'GT-01', remaining: 12 }] })
  })

  it.each([
    [{ ...gloves, name: ' composite  a2 ' }, 409, 'ITEM_NAME_TAKEN', 'name'],
    [{ ...gloves, firstLot: { ...firstLot, expiryDate: '2026-09-04' } }, 422, 'BATCH_ALREADY_EXPIRED', 'firstLot.expiryDate'],
    [{ ...gloves, name: '  ' }, 400, 'VALIDATION_FAILED', 'name'],
    [{ ...gloves, reorderAt: -1 }, 400, 'VALIDATION_FAILED', 'reorderAt'],
    [{ ...gloves, firstLot: { ...firstLot, quantity: 0 } }, 400, 'VALIDATION_FAILED', 'firstLot.quantity'],
  ])('%j → %s %s, and nothing is added', async (payload, status, code, field) => {
    const t = api()
    const before = (await stock(t)).items.length
    const r = await add(t, payload)
    expect([r.statusCode, r.json().error]).toEqual([status, expect.objectContaining({ code, field })])
    expect((await stock(t)).items).toHaveLength(before)
  })
})

describe('POST /inventory-items/:id', () => {
  const change = (t: TestApi, payload: Record<string, unknown>, id = 'it-comp-a2') => t.inject({ method: 'POST', url: `/api/clinic/inventory-items/${id}`, as: 'u-mgr01', payload })
  const details = { name: 'Composite A2 (3M)', unit: 'ống', category: 'Lab', reorderAt: 30 }

  it('changes what the item is called and its minimum; the stock and lots stay', async () => {
    const t = api()
    const before = itemOf(await stock(t), 'it-comp-a2')
    expect((await change(t, details)).statusCode).toBe(200)
    expect(itemOf(await stock(t), 'it-comp-a2')).toEqual({ ...before, ...details, state: 'Low' })
  })

  it('its own name in other capitals is not a duplicate', async () => {
    const t = api()
    expect((await change(t, { ...details, name: 'COMPOSITE A2' })).statusCode).toBe(200)
    expect(itemOf(await stock(t), 'it-comp-a2')?.name).toBe('COMPOSITE A2')
  })

  it.each([
    [{ ...details, name: 'composite a3' }, 'it-comp-a2', 409, 'ITEM_NAME_TAKEN'],
    [details, 'it-nope', 404, 'NOT_FOUND'],
    [{ name: 'X', unit: 'y' }, 'it-comp-a2', 400, 'VALIDATION_FAILED'],
  ])('%j on %s → %s %s, and nothing changes', async (payload, id, status, code) => {
    const t = api()
    const before = await stock(t)
    const r = await change(t, payload, id)
    expect([r.statusCode, r.json().error.code]).toEqual([status, code])
    expect(await stock(t)).toEqual(before)
  })
})

describe('POST /inventory-items/:id/batches', () => {
  it('receives a lot: 201, and the stock list shows it in its FEFO place', async () => {
    const t = api()
    const r = await t.inject({
      method: 'POST', url: '/api/clinic/inventory-items/it-comp-a2/batches', as: 'u-mgr01',
      payload: { lotNumber: 'CA2-2609', expiryDate: '2027-03-31', quantity: 10, unitCostVnd: 205000, vendorId: 'v-03' },
    })

    expect(r.statusCode).toBe(201)
    expect(r.json()).toMatchObject({ onHand: 38 })
    expect(itemOf(await stock(t), 'it-comp-a2')?.lots.map((l) => l.lotNumber)).toEqual(['CA2-2405', 'CA2-2609', 'CA2-2508'])
  })

  it.each([
    [{ lotNumber: 'X', expiryDate: '2026-09-04', quantity: 1, unitCostVnd: 1 }, 422, 'BATCH_ALREADY_EXPIRED', 'expiryDate'],
    [{ lotNumber: 'CA2-2405', expiryDate: '2027-01-01', quantity: 1, unitCostVnd: 1 }, 409, 'BATCH_LOT_DUPLICATE', 'lotNumber'],
    [{ lotNumber: 'X', expiryDate: '2027-01-01', quantity: 0, unitCostVnd: 1 }, 400, 'VALIDATION_FAILED', 'quantity'],
    [{ lotNumber: 'X', expiryDate: '31/01/2027', quantity: 1, unitCostVnd: 1 }, 400, 'VALIDATION_FAILED', 'expiryDate'],
  ])('%j → %s %s', async (payload, status, code, field) => {
    const r = await api().inject({ method: 'POST', url: '/api/clinic/inventory-items/it-comp-a2/batches', as: 'u-mgr01', payload })
    expect([r.statusCode, r.json().error]).toEqual([status, expect.objectContaining({ code, field })])
  })

  it('an unknown item is 404', async () => {
    const r = await api().inject({
      method: 'POST', url: '/api/clinic/inventory-items/it-nope/batches', as: 'u-mgr01',
      payload: { lotNumber: 'X', expiryDate: '2027-01-01', quantity: 1, unitCostVnd: 1 },
    })
    expect([r.statusCode, r.json().error.code]).toEqual([404, 'NOT_FOUND'])
  })

  it('there is no route that edits or removes a movement', async () => {
    const t = api()
    for (const method of ['PUT', 'PATCH', 'DELETE'] as const) {
      expect((await t.inject({ method, url: '/api/clinic/inventory-logs/lg-01', as: 'u-mgr01' })).statusCode).toBe(404)
    }
  })
})

describe('POST /inventory-items/:id/consumptions', () => {
  const consume = (t: TestApi, payload: Record<string, unknown>, item = 'it-comp-a2') =>
    t.inject({ method: 'POST', url: `/api/clinic/inventory-items/${item}/consumptions`, as: 'u-mgr01', payload })

  it('draws by FEFO for a started procedure: 201, the lot and on-hand move, the procedure lists it', async () => {
    const t = api()
    const r = await consume(t, { quantity: 2, procedureId: 'pr-07', doneBy: 'u-ast01' })
    const used = await t.inject({ method: 'GET', url: '/api/clinic/procedures/pr-07/materials', as: 'u-mgr01' })

    expect([r.statusCode, r.json()]).toEqual([201, expect.objectContaining({ lotNumber: 'CA2-2405', onHand: 26 })])
    expect(itemOf(await stock(t), 'it-comp-a2')?.lots[0]).toMatchObject({ lotNumber: 'CA2-2405', remaining: 6 })
    expect(used.json().materials).toEqual([expect.objectContaining({ item: 'Composite A2', quantity: 2, by: 'Đỗ Văn Nam' })])
  })

  it.each([
    [{ quantity: 1, batchId: 'b-a2-new' }, 409, 'FEFO_OLDER_LOT_OPEN', 'batchId'],
    [{ quantity: 1, batchId: 'b-a3' }, 422, 'LOG_BATCH_WRONG_ITEM', 'batchId'],
    [{ quantity: 1, procedureId: 'pr-04' }, 422, 'PROCEDURE_NOT_STARTED', 'procedureId'],
    [{ quantity: 99 }, 422, 'STOCK_INSUFFICIENT', 'quantity'],
    [{ quantity: -1 }, 400, 'VALIDATION_FAILED', 'quantity'],
  ])('%j → %s %s', async (payload, status, code, field) => {
    const r = await consume(api(), payload)
    expect([r.statusCode, r.json().error]).toEqual([status, expect.objectContaining({ code, field })])
  })
})

describe('POST /inventory-batches/:id/write-off', () => {
  it('a lot still in date is refused; one already empty is refused', async () => {
    const t = api()
    const inDate = await t.inject({ method: 'POST', url: '/api/clinic/inventory-batches/b-lido-s/write-off', as: 'u-mgr01', payload: {} })
    const empty = await t.inject({ method: 'POST', url: '/api/clinic/inventory-batches/b-lido-x/write-off', as: 'u-mgr01', payload: {} })
    expect([inDate.statusCode, inDate.json().error.code, empty.json().error.code]).toEqual([409, 'LOT_NOT_EXPIRED', 'LOT_EMPTY'])
  })
})
