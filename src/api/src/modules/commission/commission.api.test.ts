/**
 * Commission through the real router (slice S19): a month of entries for the
 * payroll group, and the roles that do not reach it. Codes only (§8).
 * Seed: the assistant's September entries are ce-08, ce-10, ce-12 and ce-14.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import type { Commission } from './get-commission.js'
import { commissionRoutes } from './commission.routes.js'

const open: TestApi[] = []
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})
function api(): TestApi {
  const t = createTestApi({ routes: { clinic: [commissionRoutes] } })
  open.push(t)
  return t
}

describe('GET /commission/staff', () => {
  it('lists who earns commission: doctors, the assistant and the receptionist, not the manager or accountant', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/commission/staff', as: 'u-mgr01' })
    const roles = new Set((r.json() as { staff: { role: string }[] }).staff.map((s) => s.role))
    expect([...roles].sort()).toEqual(['Assistant', 'Doctor', 'Receptionist'])
  })
})

describe('GET /commission', () => {
  it("the assistant's September: four pending entries at the catch-all 5%", async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/commission?staffId=st-ast01&month=2026-09', as: 'u-mgr01' })
    const c = r.json() as Commission
    expect(c.entries.map((e) => [e.id, e.rule.id, e.rule.scope, e.baseVnd, e.amountVnd, e.settled])).toEqual([
      ['ce-08', 'cr-02', 'role', 3_000_000, 150_000, false],
      ['ce-10', 'cr-02', 'role', 500_000, 25_000, false],
      ['ce-12', 'cr-02', 'role', 500_000, 25_000, false],
      ['ce-14', 'cr-02', 'role', 2_400_000, 120_000, false],
    ])
    expect([c.staff.name, c.totalVnd]).toEqual(['Đỗ Văn Nam', 320_000])
  })

  it('August is settled into payroll', async () => {
    const c = (await api().inject({ method: 'GET', url: '/api/clinic/commission?staffId=st-doc01&month=2026-08', as: 'u-mgr01' })).json() as Commission
    expect(c.entries.map((e) => [e.id, e.settled])).toEqual([['ce-01', true], ['ce-02', true]])
  })

  it.each(['u-rec01', 'u-doc01', 'u-ast01'])('%s is not in the payroll group → 403', async (as) => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/commission?staffId=st-ast01', as })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })

  it('an unknown staff member → 404', async () => {
    const r = await api().inject({ method: 'GET', url: '/api/clinic/commission?staffId=st-nope', as: 'u-mgr01' })
    expect([r.statusCode, r.json().error.code]).toEqual([404, 'NOT_FOUND'])
  })
})
