/**
 * Billing through the real router, the staff guard and the error handler:
 * codes and fields asserted at the HTTP edge exactly as the clinic app reads
 * them (`conventions.md` §8).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { CATALOGUE } from '../../shared/errors/catalogue.js'
import { clinicalRoutes } from '../clinical/clinical.routes.js'
import { planningRoutes } from '../planning/planning.routes.js'
import { billingRoutes } from './billing.routes.js'

const open: TestApi[] = []

function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [planningRoutes, clinicalRoutes, billingRoutes] } })
  open.push(created)
  return created
}

afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const post = (t: TestApi, url: string, payload: unknown = {}) =>
  t.inject({ method: 'POST', url, as: t.staffId, payload: payload as Record<string, unknown> })
const get = (t: TestApi, url: string) => t.inject({ method: 'GET', url, as: t.staffId })
const del = (t: TestApi, url: string) => t.inject({ method: 'DELETE', url, as: t.staffId })

interface Invoice {
  id: string
  status: string
  legalNumber: string | null
  totalVnd: number
  lines: Array<{ id: string; sessionId: string | null; amountVnd: number }>
}

describe('a completed session goes onto a draft invoice', () => {
  it('complete ps-05 → it is offered → open a draft → add it → take it off again', async () => {
    const t = api()
    expect((await post(t, '/api/clinic/sessions/ps-05/complete')).statusCode).toBe(200)

    const billing = (await get(t, '/api/clinic/plans/tp-03/billing')).json<{ billable: Array<{ sessionId: string; amountVnd: number }> }>()
    expect(billing.billable).toEqual([expect.objectContaining({ sessionId: 'ps-05', amountVnd: 3_850_000 })])

    const opened = await post(t, '/api/clinic/plans/tp-03/invoices')
    expect(opened.statusCode).toBe(201)
    const { id } = opened.json<Invoice>()

    const added = await post(t, `/api/clinic/invoices/${id}/lines`, { sessionId: 'ps-05' })
    expect(added.statusCode).toBe(201)
    expect(added.json<Invoice>()).toMatchObject({ status: 'Draft', legalNumber: null, totalVnd: 3_850_000 })

    const invoice = (await get(t, `/api/clinic/invoices/${id}`)).json<Invoice>()
    const lineId = invoice.lines[0]?.id ?? ''
    expect(invoice.lines).toEqual([expect.objectContaining({ sessionId: 'ps-05', amountVnd: 3_850_000 })])

    const removed = await del(t, `/api/clinic/invoices/${id}/lines/${lineId}`)
    expect(removed.statusCode).toBe(200)
    expect(removed.json<Invoice>()).toMatchObject({ lines: [], totalVnd: 0 })
  })
})

describe('issuing: preview the discount, then issue once', () => {
  const issue = (t: TestApi, id: string, payload: Record<string, unknown>, key?: string) =>
    t.inject({
      method: 'POST',
      url: `/api/clinic/invoices/${id}/issue`,
      as: t.staffId,
      payload,
      headers: key === undefined ? {} : { 'idempotency-key': key },
    })

  async function draftWithRootCanal(t: TestApi): Promise<string> {
    await post(t, '/api/clinic/sessions/ps-05/complete')
    const { id } = (await post(t, '/api/clinic/plans/tp-03/invoices')).json<Invoice>()
    await post(t, `/api/clinic/invoices/${id}/lines`, { sessionId: 'ps-05' })
    return id
  }

  it('the preview shows the approved 10%; issuing with that figure stamps the number; a repeat returns it again', async () => {
    const t = api()
    const id = await draftWithRootCanal(t)

    const preview = await get(t, `/api/clinic/invoices/${id}/issue-preview`)
    expect(preview.statusCode).toBe(200)
    expect(preview.json()).toMatchObject({
      chosen: { kind: 'approved', id: 'dp-01', discountVnd: 350_000 },
      discountVnd: 350_000,
      vatVnd: 315_000,
      totalVnd: 3_465_000,
    })

    const issued = await issue(t, id, { discountVnd: 350_000 }, 'k-1')
    expect(issued.statusCode).toBe(200)
    expect(issued.json<Invoice>()).toMatchObject({ status: 'Issued', legalNumber: '1C26TAA-0000006', totalVnd: 3_465_000 })

    const again = await issue(t, id, { discountVnd: 350_000 }, 'k-1')
    expect(again.statusCode).toBe(200)
    expect(again.json()).toEqual(issued.json())

    const after = await get(t, `/api/clinic/invoices/${id}/issue-preview`)
    expect(after.statusCode).toBe(409)
    expect(after.json()).toMatchObject({ error: { code: 'INVOICE_NOT_DRAFT' } })
  })

  it('the preview says why a voucher does not count', async () => {
    const t = api()
    const id = await draftWithRootCanal(t)
    const preview = await get(t, `/api/clinic/invoices/${id}/issue-preview?voucherCode=TET2026`)
    expect(preview.json()).toMatchObject({ voucher: { code: 'TET2026', problem: 'PROMOTION_NOT_REDEEMABLE' }, chosen: { kind: 'approved' } })
  })

  it('400 IDEMPOTENCY_KEY_REQUIRED; 409 IDEMPOTENCY_KEY_REUSED; 422 with the field for a rule', async () => {
    const t = api()
    const id = await draftWithRootCanal(t)

    const noKey = await issue(t, id, { discountVnd: 350_000 })
    expect(noKey.statusCode).toBe(400)
    expect(noKey.json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', field: 'Idempotency-Key' } })

    const mismatch = await issue(t, id, { discountVnd: 0 }, 'k-2')
    expect(mismatch.statusCode).toBe(422)
    expect(mismatch.json()).toMatchObject({ error: { code: 'DISCOUNT_MISMATCH', field: 'discountVnd' } })

    await issue(t, id, { discountVnd: 350_000 }, 'k-2')
    const reused = await issue(t, id, { voucherCode: 'XASH', discountVnd: 350_000 }, 'k-2')
    expect(reused.statusCode).toBe(409)
    expect(reused.json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } })
  })
})

describe('payments: recorded once, and the status follows', () => {
  const pay = (t: TestApi, payload: Record<string, unknown>, key?: string) =>
    t.inject({
      method: 'POST',
      url: '/api/clinic/invoices/inv-05/payments',
      as: t.staffId,
      payload,
      headers: key === undefined ? {} : { 'idempotency-key': key },
    })

  it('paying the 660,000 left on inv-05 marks it Paid; a repeat with the same key records nothing more', async () => {
    const t = api()
    const before = (await get(t, '/api/clinic/invoices/inv-05')).json()
    expect(before).toMatchObject({ status: 'PartiallyPaid', paidVnd: 1_500_000, balanceDueVnd: 660_000 })

    const paid = await pay(t, { amountVnd: 660_000, method: 'Cash', timing: 'PostChair' }, 'till-1')
    expect(paid.statusCode).toBe(201)
    expect(paid.json()).toMatchObject({ status: 'Paid', balanceDueVnd: 0 })

    const again = await pay(t, { amountVnd: 660_000, method: 'Cash', timing: 'PostChair' }, 'till-1')
    expect(again.json()).toEqual(paid.json())
    expect((await get(t, '/api/clinic/invoices/inv-05')).json<{ payments: unknown[] }>().payments).toHaveLength(2)
  })

  it('400 IDEMPOTENCY_KEY_REQUIRED; 400 on a bad method; 422 PAYMENT_EXCEEDS_BALANCE on amountVnd', async () => {
    const t = api()
    expect((await pay(t, { amountVnd: 1, method: 'Cash' })).json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } })

    const badMethod = await pay(t, { amountVnd: 1, method: 'Cheque' }, 'k')
    expect(badMethod.statusCode).toBe(400)
    expect(badMethod.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'method' } })

    const tooMuch = await pay(t, { amountVnd: 660_001, method: 'Cash', timing: 'PostChair' }, 'k')
    expect(tooMuch.statusCode).toBe(422)
    expect(tooMuch.json()).toMatchObject({ error: { code: 'PAYMENT_EXCEEDS_BALANCE', field: 'amountVnd' } })
  })
})

describe('credits and refunds: an issued invoice is corrected, then the patient paid back', () => {
  const refund = (t: TestApi, id: string, payload: Record<string, unknown>, key?: string) =>
    t.inject({
      method: 'POST',
      url: `/api/clinic/invoices/${id}/refunds`,
      as: t.staffId,
      payload,
      headers: key === undefined ? {} : { 'idempotency-key': key },
    })

  it('credit the filling on inv-05: the total drops to 0 and the 1,500,000 paid is owed back; refund it once', async () => {
    const t = api()
    const credited = await post(t, '/api/clinic/invoices/inv-05/credits', { lineId: 'il-08', reason: 'Filling replaced under warranty' })
    expect(credited.statusCode).toBe(201)
    expect(credited.json()).toMatchObject({ totalVnd: 0, owedToPatientVnd: 1_500_000, status: 'Paid' })

    const paidBack = await refund(t, 'inv-05', { amountVnd: 1_500_000, method: 'BankTransfer' }, 'r-1')
    expect(paidBack.statusCode).toBe(201)
    expect(paidBack.json()).toMatchObject({ refundedVnd: 1_500_000, owedToPatientVnd: 0 })
    expect((await refund(t, 'inv-05', { amountVnd: 1_500_000, method: 'BankTransfer' }, 'r-1')).json()).toEqual(paidBack.json())
  })

  it('400 on a missing key or a too-short reason; 422 REFUND_NEEDS_CREDIT; 409 LINE_ALREADY_CREDITED', async () => {
    const t = api()
    expect((await refund(t, 'inv-04', { amountVnd: 1, method: 'Cash' })).json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } })

    const noCredit = await refund(t, 'inv-04', { amountVnd: 1, method: 'Cash' }, 'r-2')
    expect(noCredit.statusCode).toBe(422)
    expect(noCredit.json()).toMatchObject({ error: { code: 'REFUND_NEEDS_CREDIT' } })

    const terse = await post(t, '/api/clinic/invoices/inv-05/credits', { lineId: 'il-08', reason: 'x' })
    expect(terse.statusCode).toBe(400)
    expect(terse.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'reason' } })

    const twice = await post(t, '/api/clinic/invoices/inv-01/credits', { lineId: 'il-02', reason: 'Already refunded' })
    expect(twice.statusCode).toBe(409)
    expect(twice.json()).toMatchObject({ error: { code: 'LINE_ALREADY_CREDITED', field: 'lineId' } })
  })
})

describe('refusals at the HTTP edge', () => {
  it('400 VALIDATION_FAILED on sessionId: name exactly one piece of work', async () => {
    const t = api()
    const { id } = (await post(t, '/api/clinic/plans/tp-03/invoices')).json<Invoice>()
    for (const body of [{}, { sessionId: 'ps-05', procedureId: 'pr-07' }]) {
      const response = await post(t, `/api/clinic/invoices/${id}/lines`, body)
      expect(response.statusCode).toBe(400)
      expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED', field: 'sessionId' } })
    }
  })

  it('26 — 422 LINE_SESSION_NOT_COMPLETED on sessionId', async () => {
    const t = api()
    const { id } = (await post(t, '/api/clinic/plans/tp-03/invoices')).json<Invoice>()
    const response = await post(t, `/api/clinic/invoices/${id}/lines`, { sessionId: 'ps-05' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'LINE_SESSION_NOT_COMPLETED', field: 'sessionId' } })
  })

  it('409 INVOICE_DRAFT_EXISTS on planId', async () => {
    const t = api()
    await post(t, '/api/clinic/plans/tp-03/invoices')
    const again = await post(t, '/api/clinic/plans/tp-03/invoices')
    expect(again.statusCode).toBe(409)
    expect(again.json()).toMatchObject({ error: { code: 'INVOICE_DRAFT_EXISTS', field: 'planId' } })
  })

  it('the same refusal, worded in Vietnamese when the request asks: same code, same field', async () => {
    const t = api()
    await post(t, '/api/clinic/plans/tp-03/invoices')
    const again = await t.inject({
      method: 'POST',
      url: '/api/clinic/plans/tp-03/invoices',
      as: t.staffId,
      payload: {},
      headers: { 'accept-language': 'vi' },
    })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toMatchObject({
      error: { code: 'INVOICE_DRAFT_EXISTS', field: 'planId', message: CATALOGUE.INVOICE_DRAFT_EXISTS.vi },
    })
  })

  it('30 — 422 LINE_IMMUTABLE_ONCE_ISSUED, and no route edits a line at all', async () => {
    const t = api()
    const removed = await del(t, '/api/clinic/invoices/inv-05/lines/il-08')
    expect(removed.statusCode).toBe(422)
    expect(removed.json()).toMatchObject({ error: { code: 'LINE_IMMUTABLE_ONCE_ISSUED' } })

    for (const method of ['PUT', 'PATCH'] as const) {
      const edit = await t.inject({ method, url: '/api/clinic/invoices/inv-05/lines/il-08', as: t.staffId, payload: {} })
      expect(edit.statusCode).toBe(404)
    }
  })

  it('404 for an invoice that does not exist', async () => {
    const t = api()
    expect((await get(t, '/api/clinic/invoices/inv-nope')).statusCode).toBe(404)
  })
})

describe('deposits (S10)', () => {
  const post = (t: TestApi, url: string, payload: Record<string, unknown>, key?: string) =>
    t.inject({ method: 'POST', url: `/api/clinic${url}`, as: t.staffId, payload, headers: key === undefined ? {} : { 'idempotency-key': key } })

  it('take, apply and refund over HTTP; each needs a key; 110 answers with its code and field', async () => {
    const t = api()

    const keyless = await post(t, '/patients/u-pat03/deposits', { amountVnd: 1_000_000, method: 'Cash' })
    const taken = await post(t, '/patients/u-pat03/deposits', { amountVnd: 1_000_000, method: 'Cash', planId: 'tp-03' }, 'dep-1')
    const id = taken.json<{ id: string }>().id
    const applied = await post(t, `/deposits/${id}/allocations`, { invoiceLineId: 'il-08', amountVnd: 660_000 }, 'apply-1')
    const tooMuch = await post(t, `/deposits/${id}/refunds`, { amountVnd: 340_001, method: 'Cash', reason: 'Plan reduced' }, 'refund-1')
    const panel = await get(t, '/api/clinic/patients/u-pat03/deposits')

    expect([keyless.statusCode, keyless.json().error.code]).toEqual([400, 'IDEMPOTENCY_KEY_REQUIRED'])
    expect(taken.statusCode).toBe(201)
    expect(applied.json()).toMatchObject({ amountVnd: 660_000, invoiceStatus: 'Paid' })
    expect([tooMuch.statusCode, tooMuch.json().error]).toEqual([422, expect.objectContaining({ code: 'DEPOSIT_REFUND_EXCEEDS_BALANCE', field: 'amountVnd' })])
    expect(panel.json().deposits[0]).toMatchObject({ id, amountVnd: 1_000_000, allocatedVnd: 660_000, remainingVnd: 340_000 })
  })
})

describe('collecting per item (S10.2)', () => {
  it('the due list, then a pre-chair payment refused on timing (120) and without it (121)', async () => {
    const t = api()
    const pay = (payload: Record<string, unknown>, key: string) =>
      t.inject({ method: 'POST', url: '/api/clinic/invoices/inv-05/payments', as: t.staffId, payload, headers: { 'idempotency-key': key } })

    const due = await get(t, '/api/clinic/visits/v-06/due')
    const untimed = await pay({ amountVnd: 10_000, method: 'Cash' }, 'c-1')
    const early = await pay({ amountVnd: 10_000, method: 'Cash', timing: 'PreChair', visitId: 'v-06', allocations: [{ invoiceLineId: 'il-08', amountVnd: 10_000 }] }, 'c-2')
    const after = await pay({ amountVnd: 10_000, method: 'Cash', timing: 'PostChair', visitId: 'v-06', allocations: [{ invoiceLineId: 'il-08', amountVnd: 10_000 }] }, 'c-3')

    expect(due.json()).toMatchObject({ patient: 'Phạm Thị Ngọc', totalDueVnd: 660_000 })
    expect([untimed.statusCode, untimed.json().error]).toEqual([422, expect.objectContaining({ code: 'PAYMENT_TIMING_REQUIRED', field: 'timing' })])
    expect([early.statusCode, early.json().error.code]).toEqual([422, 'PAYMENT_TIMING_MISMATCH'])
    expect(after.statusCode).toBe(201)
    expect((await get(t, '/api/clinic/visits/v-06/due')).json().totalDueVnd).toBe(650_000)
  })
})
