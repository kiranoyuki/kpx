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
    expect(list.map((r) => [r.staff.id, r.status, r.netPayVnd])).toEqual([['st-ast01', 'Draft', 320_000]])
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
