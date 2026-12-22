/** "Lập hoá đơn" and "Thu tiền", each one entry. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
const balance = (t: ManagerApi, id: string) => t.row('SELECT balance_due, status FROM v_invoice_balance WHERE invoice_id = ?', id)
const finishWork = (t: ManagerApi) => t.post('/procedures/pr-07/session-records', { performedBy: 'st-doc01' })

describe('POST /plans/:id/bill', () => {
  it('invoices the finished work and issues it; the same key answers the same invoice', async () => {
    const t = api()
    await finishWork(t)
    const [status, invoice] = await t.post('/plans/tp-03/bill', {}, 'bill-1')
    expect([status, invoice.status, invoice.lines.length]).toEqual([201, 'Issued', 1])
    expect((await t.post('/plans/tp-03/bill', {}, 'bill-1'))[1].id).toBe(invoice.id)
    expect((await t.post('/plans/tp-03/bill', {}, 'bill-2'))[1].error.code).toBe('INVOICE_NO_LINES')
  })

  it('rolls back: when a line fails there is no invoice', async () => {
    const t = api()
    await finishWork(t)
    const before = t.row('SELECT count(*) AS n FROM invoice').n
    t.breakWritesTo('invoice_line')
    expect((await t.post('/plans/tp-03/bill', {}, 'bill-1'))[0]).toBe(500)
    expect(t.row('SELECT count(*) AS n FROM invoice').n).toBe(before)
  })
})

describe('POST /invoices/:id/collect', () => {
  it('part, then the rest: the balance falls and the invoice ends Paid', async () => {
    const t = api()
    const [status] = await t.post('/invoices/inv-05/collect', { amountVnd: 200_000, method: 'Cash', doneBy: 'u-acc01' }, 'k1')
    expect([status, balance(t, 'inv-05')]).toEqual([201, { balance_due: 460_000, status: 'PartiallyPaid' }])
    expect(t.row("SELECT received_by, method FROM payment WHERE amount = 200000 AND invoice_id = 'inv-05'")).toEqual({ received_by: 'u-acc01', method: 'Cash' })
    await t.post('/invoices/inv-05/collect', { amountVnd: 200_000, method: 'Cash', doneBy: 'u-acc01' }, 'k1')
    expect(balance(t, 'inv-05').balance_due).toBe(460_000)
    await t.post('/invoices/inv-05/collect', { amountVnd: 460_000, method: 'BankTransfer' }, 'k2')
    expect(balance(t, 'inv-05')).toEqual({ balance_due: 0, status: 'Paid' })
  })

  it('from the deposit held, up to what is left of it', async () => {
    const t = api()
    expect((await t.post('/invoices/inv-05/collect', { amountVnd: 400_000, method: 'Deposit' }, 'k1'))[1].error)
      .toMatchObject({ code: 'DEPOSIT_ALLOCATION_EXCEEDS_BALANCE', field: 'amountVnd' })
    expect((await t.post('/invoices/inv-05/collect', { amountVnd: 300_000, method: 'Deposit' }, 'k2'))[0]).toBe(201)
    expect(balance(t, 'inv-05').balance_due).toBe(360_000)
    expect(t.row("SELECT remaining_vnd FROM v_deposit_balance WHERE deposit_id = 'dep-01'")).toEqual({ remaining_vnd: 0 })
  })

  it('never more than is owed, and nothing on a paid invoice', async () => {
    const t = api()
    expect((await t.post('/invoices/inv-05/collect', { amountVnd: 660_001, method: 'Cash' }, 'k1'))[1].error).toMatchObject({ code: 'PAYMENT_EXCEEDS_BALANCE', field: 'amountVnd' })
    expect((await t.post('/invoices/inv-01/collect', { amountVnd: 1, method: 'Cash' }, 'k2'))[1].error.code).toBe('INVOICE_NOT_PAYABLE')
  })

  it('rolls back: money that cannot be placed on a line is not taken', async () => {
    const t = api()
    t.breakWritesTo('payment_allocation')
    expect((await t.post('/invoices/inv-05/collect', { amountVnd: 100_000, method: 'Cash' }, 'k1'))[0]).toBe(500)
    expect(balance(t, 'inv-05').balance_due).toBe(660_000)
  })
})
