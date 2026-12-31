/**
 * "Thu" on a patient's page: the invoice and the payment in one entry. Phạm Thị
 * Ngọc's plan `tp-03` has an approved 10% off, 660,000 still owed on `inv-05`,
 * and a deposit with 300,000 left.
 */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
const HERE = '/patients/u-pat03/settlements'
const finishWork = (t: ManagerApi) => t.post('/procedures/pr-07/session-records', { performedBy: 'st-doc01' })
const shown = async (t: ManagerApi) => (await t.get('/desk/patients/u-pat03'))[1].unbilled[0]
const left = (t: ManagerApi, id: string) => t.row('SELECT balance_due, status FROM v_invoice_balance WHERE invoice_id = ?', id)
const count = (t: ManagerApi, table: string) => t.row(`SELECT count(*) AS n FROM ${table}`).n
const cash = (amountVnd: number) => ({ amountVnd, method: 'Cash' })

/** The finished work of `tp-03`, as the desk is shown it. */
async function ready(t: ManagerApi) {
  await finishWork(t)
  const { planId, amountVnd: totalVnd, ...rest } = await shown(t)
  return { ...rest, totalVnd, bills: [{ planId, totalVnd }] }
}

describe('what is not invoiced yet', () => {
  it('is said at the amount the invoice will come to, with the discount off', async () => {
    const t = api()
    const { items, discountVnd, totalVnd } = await ready(t)
    const full = items.reduce((n: number, i: any) => n + i.amountVnd, 0) // eslint-disable-line @typescript-eslint/no-explicit-any -- a JSON answer
    expect(items).toMatchObject([{ procedureId: 'pr-07', sessionNumber: 1, problem: null }])
    expect([discountVnd, totalVnd]).toEqual([full / 10, full - full / 10])
    const [, invoice] = await t.post('/plans/tp-03/bill', {}, 'b1')
    expect([invoice.totalVnd, invoice.discountVnd]).toEqual([totalVnd, discountVnd])
  })

  it('is every piece of work of the plan, also what waits on a draft', async () => {
    const t = api()
    await finishWork(t)
    const before = await shown(t)
    const [, draft] = await t.post('/plans/tp-03/invoices')
    await t.post(`/invoices/${String(draft.id)}/lines`, { procedureId: null, sessionId: before.items[0].sessionId })
    const after = await shown(t)
    expect([after.items.length, after.amountVnd]).toEqual([1, before.amountVnd])
    expect((await t.post('/plans/tp-03/bill', {}, 'b1'))[1].totalVnd).toBe(before.amountVnd)
  })
})

describe('POST /patients/:id/settlements', () => {
  it('makes the invoice and takes the money for it, once per key', async () => {
    const t = api()
    const { bills, totalVnd } = await ready(t)
    const [status, done] = await t.post(HERE, { bills, payment: cash(totalVnd), doneBy: 'u-acc01' }, 'k1')
    expect([status, done]).toEqual([201, { invoices: [{ id: expect.any(String), number: expect.stringContaining('TAA'), isNew: true, leftVnd: 0 }], paidVnd: totalVnd }])
    expect(left(t, done.invoices[0].id)).toEqual({ balance_due: 0, status: 'Paid' })
    expect(t.row('SELECT received_by, method, amount FROM payment WHERE invoice_id = ?', done.invoices[0].id)).toEqual({ received_by: 'u-acc01', method: 'Cash', amount: totalVnd })
    expect((await t.post(HERE, { bills, payment: cash(totalVnd), doneBy: 'u-acc01' }, 'k1'))[1]).toEqual(done)
    const { unbilled, invoices } = (await t.get('/desk/patients/u-pat03'))[1]
    expect(unbilled).toEqual([])
    expect(invoices[0].lines).toMatchObject([{ procedureId: 'pr-07' }])
  })

  it('pays the oldest invoice first, and what is short stays on the new one', async () => {
    const t = api()
    const { bills, totalVnd } = await ready(t)
    const [, { invoices }] = await t.post(HERE, { bills, invoiceIds: ['inv-05'], payment: cash(700_000) }, 'k1')
    expect(invoices).toMatchObject([{ id: 'inv-05', isNew: false, leftVnd: 0 }, { isNew: true, leftVnd: totalVnd - 40_000 }])
    expect(left(t, 'inv-05').status).toBe('Paid')
    expect(left(t, invoices[1].id)).toEqual({ balance_due: totalVnd - 40_000, status: 'PartiallyPaid' })
  })

  it('takes it out of the deposit held, up to what is left of it', async () => {
    const t = api()
    const { bills } = await ready(t)
    const all = { bills, invoiceIds: ['inv-05'] }
    expect((await t.post(HERE, { ...all, payment: { amountVnd: 300_001, method: 'Deposit' } }, 'k1'))[1].error).toMatchObject({ code: 'DEPOSIT_ALLOCATION_EXCEEDS_BALANCE', field: 'amountVnd' })
    expect((await t.post(HERE, { ...all, payment: { amountVnd: 300_000, method: 'Deposit' } }, 'k2'))[0]).toBe(201)
    expect(left(t, 'inv-05').balance_due).toBe(360_000)
  })

  it('without a payment only makes the invoice; without work only pays the old one', async () => {
    const t = api()
    const { bills, totalVnd } = await ready(t)
    const paid = count(t, 'payment')
    expect((await t.post(HERE, { bills }, 'k1'))[1]).toMatchObject({ invoices: [{ isNew: true, leftVnd: totalVnd }], paidVnd: 0 })
    expect(count(t, 'payment')).toBe(paid)
    expect((await t.post(HERE, { invoiceIds: ['inv-05'], payment: cash(660_000) }, 'k2'))[1]).toMatchObject({ invoices: [{ id: 'inv-05', leftVnd: 0 }] })
    expect((await t.post(HERE, {}, 'k3'))[0]).toBe(400)
  })

  it('refuses an amount nobody was shown, more than is owed, and what is another patient’s', async () => {
    const t = api()
    const { bills, totalVnd } = await ready(t)
    const [before, paid] = [count(t, 'invoice'), count(t, 'payment')]
    const refused = async (body: object, key: string) => (await t.post(HERE, body, key))[1].error
    await t.post('/plans/tp-03/discount', { percent: 20, expiresOn: '2026-12-31', reason: 'Family' })
    expect(await refused({ bills, payment: cash(totalVnd) }, 'k1')).toMatchObject({ code: 'BILL_TOTAL_CHANGED', field: 'bills' })
    const now = [{ planId: 'tp-03', totalVnd: (await shown(t)).amountVnd }]
    expect(await refused({ bills: now, payment: cash(totalVnd) }, 'k2')).toMatchObject({ code: 'PAYMENT_EXCEEDS_BALANCE', field: 'amountVnd' })
    expect(await refused({ bills: [{ planId: 'tp-01', totalVnd: 0 }] }, 'k3')).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'bills' })
    expect(await refused({ invoiceIds: ['inv-01'], payment: cash(1) }, 'k4')).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'invoiceIds' })
    expect([count(t, 'invoice'), count(t, 'payment')]).toEqual([before, paid])

    // Invoiced on another screen meanwhile: nothing is left of what was shown.
    await t.post('/plans/tp-03/bill', {}, 'k5')
    expect(await refused({ bills: now, payment: cash(1) }, 'k6')).toMatchObject({ code: 'BILL_TOTAL_CHANGED', field: 'bills' })
    expect(count(t, 'payment')).toBe(paid)
  })

  it('rolls back: when the money cannot be written down there is no invoice either', async () => {
    const t = api()
    const { bills, totalVnd } = await ready(t)
    const before = count(t, 'invoice')
    t.breakWritesTo('payment')
    expect((await t.post(HERE, { bills, payment: cash(totalVnd) }, 'k1'))[0]).toBe(500)
    expect(count(t, 'invoice')).toBe(before)
    expect((await shown(t)).amountVnd).toBe(totalVnd)
  })
})
