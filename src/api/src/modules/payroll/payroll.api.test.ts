/** Pay runs through the real router (slice S19.2): open, list, read, and who may. Codes only (§8). */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { payrollRoutes } from './payroll.routes.js'
import type { PayRun, PayRunSummary } from './run-view.js'

const open: TestApi[] = []
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})
function api(): TestApi {
  const t = createTestApi({ routes: { clinic: [payrollRoutes] } })
  open.push(t)
  return t
}

describe('/payroll/runs', () => {
  it('the accountant opens the assistant’s September, then reads it back and in the month’s list', async () => {
    const t = api()
    const opened = await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-ast01', month: '2026-09' } })
    expect(opened.statusCode).toBe(201)
    const run = opened.json() as PayRun
    expect([run.staff.name, run.commissionVnd, run.commission.length]).toEqual(['Đỗ Văn Nam', 320_000, 4])

    const read = (await t.inject({ method: 'GET', url: `/api/clinic/payroll/runs/${run.id}`, as: 'u-mgr01' })).json() as PayRun
    expect(read.commission.map((e) => e.id)).toEqual(['ce-08', 'ce-10', 'ce-12', 'ce-14'])
    const list = (await t.inject({ method: 'GET', url: '/api/clinic/payroll/runs?month=2026-09', as: 'u-mgr01' })).json() as PayRunSummary[]
    expect(list.map((r) => [r.staff.id, r.status, r.netPayVnd])).toEqual([['st-ast01', 'Draft', 1_755_000]])
  })

  it('August, paid, is listed as recorded', async () => {
    const list = (await api().inject({ method: 'GET', url: '/api/clinic/payroll/runs?month=2026-08', as: 'u-acc01' })).json() as PayRunSummary[]
    expect(list.find((r) => r.staff.id === 'st-ast01')).toMatchObject({ status: 'Paid', hoursWorked: 63.5, commissionVnd: 60_000, netPayVnd: 3_312_500 })
  })

  it('an overlapping period → 422 PAYROLL_NO_OVERLAP on month', async () => {
    const r = await api().inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-doc01', month: '2026-08' } })
    expect([r.statusCode, r.json().error.code, r.json().error.field]).toEqual([422, 'PAYROLL_NO_OVERLAP', 'month'])
  })

  it('a malformed month → 400; an unknown run → 404', async () => {
    const t = api()
    expect((await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-doc01', month: '2026-9' } })).statusCode).toBe(400)
    expect((await t.inject({ method: 'GET', url: '/api/clinic/payroll/runs/pay-nope', as: 'u-acc01' })).json().error.code).toBe('NOT_FOUND')
  })

  it.each(['u-rec01', 'u-doc01'])('%s is not in the payroll group → 403', async (as) => {
    const r = await api().inject({ method: 'POST', url: '/api/clinic/payroll/runs', as, payload: { staffId: 'st-ast01', month: '2026-09' } })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })
})

describe('/payroll/adjustments and re-gathering', () => {
  it('the manager raises a credit; it waits for the next run, which gathers it', async () => {
    const t = api()
    const raised = await t.inject({ method: 'POST', url: '/api/clinic/payroll/adjustments', as: 'u-mgr01', payload: { staffId: 'st-doc04', direction: 'Credit', amountVnd: 250_000, reason: 'Weekend cover.', relatedInvoiceId: '' } })
    expect([raised.statusCode, raised.json().payRunId]).toEqual([201, null])
    const run = (await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-doc04', month: '2026-09' } })).json() as PayRun
    expect([run.creditsVnd, run.adjustments.map((a) => a.reason)]).toEqual([250_000, ['Weekend cover.']])
    const again = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/gather`, as: 'u-acc01' })
    expect([again.statusCode, (again.json() as PayRun).netPayVnd]).toEqual([200, run.netPayVnd])
  })

  it('a blank reason or a zero amount → 400; the receptionist → 403; a paid run re-gathered → 422 PAYROLL_LOCKED_ONCE_APPROVED', async () => {
    const t = api()
    const post = (payload: object, as = 'u-acc01') => t.inject({ method: 'POST', url: '/api/clinic/payroll/adjustments', as, payload })
    expect((await post({ staffId: 'st-doc04', direction: 'Credit', amountVnd: 1000, reason: '  ' })).statusCode).toBe(400)
    expect((await post({ staffId: 'st-doc04', direction: 'Debit', amountVnd: 0, reason: 'x' })).statusCode).toBe(400)
    expect((await post({ staffId: 'st-doc04', direction: 'Credit', amountVnd: 1000, reason: 'x' }, 'u-rec01')).statusCode).toBe(403)
    const locked = await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs/pay-2608-ast01/gather', as: 'u-acc01' })
    expect([locked.statusCode, locked.json().error.code]).toEqual([422, 'PAYROLL_LOCKED_ONCE_APPROVED'])
  })
})

describe('approving and paying through the router', () => {
  const shown = { hoursWorked: 17, basePayVnd: 935_000, commissionVnd: 320_000, creditsVnd: 500_000, debitsVnd: 0 }

  it('the accountant opens, the manager approves, the accountant marks it paid', async () => {
    const t = api()
    const run = (await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-ast01', month: '2026-09' } })).json() as PayRun
    const byAccountant = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/approve`, as: 'u-acc01', payload: shown })
    expect([byAccountant.statusCode, byAccountant.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
    const approved = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/approve`, as: 'u-mgr01', payload: shown })
    expect([approved.statusCode, (approved.json() as PayRun).status]).toEqual([200, 'Approved'])
    const paid = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/pay`, as: 'u-acc01' })
    expect([paid.statusCode, (paid.json() as PayRun).status]).toEqual([200, 'Paid'])
  })

  it('a mismatch → 422 with the code on its field; a missing figure → 400', async () => {
    const t = api()
    const run = (await t.inject({ method: 'POST', url: '/api/clinic/payroll/runs', as: 'u-acc01', payload: { staffId: 'st-ast01', month: '2026-09' } })).json() as PayRun
    const wrong = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/approve`, as: 'u-mgr01', payload: { ...shown, commissionVnd: 0 } })
    expect([wrong.statusCode, wrong.json().error.code, wrong.json().error.field]).toEqual([422, 'PAYROLL_COMMISSION_MISMATCH', 'commissionVnd'])
    const missing = await t.inject({ method: 'POST', url: `/api/clinic/payroll/runs/${run.id}/approve`, as: 'u-mgr01', payload: { hoursWorked: 17 } })
    expect(missing.statusCode).toBe(400)
  })
})

describe('GET /payroll/receptionist-kpi', () => {
  it('September for the desk: one follow-up kept so far, 50,000; the receptionist cannot read it', async () => {
    const t = api()
    const kpi = (await t.inject({ method: 'GET', url: '/api/clinic/payroll/receptionist-kpi?month=2026-09', as: 'u-acc01' })).json() as Array<{ staff: { id: string }; followUpsBooked: number; followUpsCompleted: number; bountiesVnd: number }>
    expect(kpi.map((k) => [k.staff.id, k.followUpsBooked, k.followUpsCompleted, k.bountiesVnd])).toEqual([['st-rec01', 2, 1, 50_000]])
    const own = await t.inject({ method: 'GET', url: '/api/clinic/payroll/receptionist-kpi?month=2026-09', as: 'u-rec01' })
    expect([own.statusCode, own.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })
})

describe('GET /payroll/staff', () => {
  it('everyone with a wage by the month’s end — the assistant not before they started in July 2026', async () => {
    const t = api()
    const names = async (month: string) => ((await t.inject({ method: 'GET', url: `/api/clinic/payroll/staff?month=${month}`, as: 'u-acc01' })).json() as { staff: { id: string }[] }).staff.map((s) => s.id)
    expect(await names('2026-09')).toContain('st-ast01')
    expect(await names('2026-06')).not.toContain('st-ast01')
    expect((await names('2026-09')).length).toBe(8)
  })
})

