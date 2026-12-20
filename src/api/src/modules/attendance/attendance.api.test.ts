/**
 * Attendance through the real router (slice S18): the assistant's own clock,
 * the accountant's timesheet side, and who reaches which. Codes and fields
 * only (§8). Seed facts are in `attendance.test.ts`.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { createTestApi, TEST_NOW, type TestApi } from '../../../test/helpers/api.js'
import { attendanceRoutes, payrollAttendanceRoutes } from './attendance.routes.js'

const open: TestApi[] = []
afterEach(async () => {
  for (const c of open.splice(0)) await c.close()
})
function api() {
  const clock = FixedClock(TEST_NOW)
  const t = createTestApi({ routes: { clinic: [attendanceRoutes, payrollAttendanceRoutes] }, clock })
  open.push(t)
  return { t, clock }
}
const code = (r: { json: () => unknown }) => (r.json() as { error: { code: string; field?: string } }).error

describe('the day of an hourly assistant, and the accountant who fixes the sheet', () => {
  it('open shift → refused; corrected by the accountant → clock in and out', async () => {
    const { t, clock } = api()
    const me = await t.inject({ method: 'GET', url: '/api/clinic/attendance/me', as: 'u-ast01' })
    expect(me.json()).toMatchObject({ staff: { id: 'st-ast01', name: 'Đỗ Văn Nam' }, month: '2026-09', hourly: true, open: { id: 'at-11', clockOut: null } })

    const twice = await t.inject({ method: 'POST', url: '/api/clinic/attendance/clock-in', as: 'u-ast01' })
    expect([twice.statusCode, code(twice).code]).toEqual([409, 'ATT_NO_OVERLAP'])

    const who = await t.inject({ method: 'GET', url: '/api/clinic/attendance/hourly-staff', as: 'u-acc01' })
    expect(who.json()).toEqual({ staff: [{ id: 'st-ast01', name: 'Đỗ Văn Nam' }] })
    const fixed = await t.inject({
      method: 'POST', url: '/api/clinic/attendance/at-11/correct', as: 'u-acc01',
      payload: { date: '2026-09-03', clockIn: '08:00', clockOut: '16:00', totalMinutes: 480, reason: 'Forgot to clock out.' },
    })
    expect([fixed.statusCode, fixed.json().totalMinutes]).toEqual([200, 480])

    const clockedIn = await t.inject({ method: 'POST', url: '/api/clinic/attendance/clock-in', as: 'u-ast01' })
    expect([clockedIn.statusCode, clockedIn.json().clockIn]).toEqual([201, '17:00'])
    clock.advance(2 * 3_600_000)
    const out = await t.inject({ method: 'POST', url: '/api/clinic/attendance/clock-out', as: 'u-ast01' })
    expect(out.json()).toMatchObject({ clockIn: '17:00', clockOut: '19:00', totalMinutes: 120 })

    const month = await t.inject({ method: 'GET', url: '/api/clinic/attendance?staffId=st-ast01&month=2026-09', as: 'u-mgr01' })
    expect(month.json()).toMatchObject({ open: null, totalMinutes: 540 + 480 + 480 + 120 })
  })

  it('a timesheet: logged with its total, refused on the field that disagrees', async () => {
    const { t } = api()
    const logged = await t.inject({ method: 'POST', url: '/api/clinic/attendance', as: 'u-acc01', payload: { staffId: 'st-ast01', date: '2026-08-31', clockIn: '08:00', clockOut: '12:30', totalMinutes: 270 } })
    expect([logged.statusCode, logged.json().totalMinutes]).toEqual([201, 270])
    const off = await t.inject({ method: 'POST', url: '/api/clinic/attendance', as: 'u-acc01', payload: { staffId: 'st-ast01', date: '2026-08-30', clockIn: '08:00', clockOut: '12:30', totalMinutes: 300 } })
    expect([off.statusCode, code(off)]).toEqual([422, expect.objectContaining({ code: 'ATT_MINUTES_MATCH', field: 'totalMinutes' })])
    const paid = await t.inject({ method: 'POST', url: '/api/clinic/attendance/at-01/correct', as: 'u-acc01', payload: { date: '2026-08-03', clockIn: '08:00', clockOut: '15:00', reason: 'Left early.' } })
    expect([paid.statusCode, code(paid).code]).toEqual([409, 'ATT_LOCKED_ONCE_SETTLED'])
  })
})

describe('who reaches which', () => {
  it('the receptionist reaches their own attendance (and is not hourly), but not the timesheets', async () => {
    const { t } = api()
    const own = await t.inject({ method: 'POST', url: '/api/clinic/attendance/clock-in', as: 'u-rec01' })
    expect([own.statusCode, code(own).code]).toEqual([422, 'ATT_HOURLY_ONLY'])
    const other = await t.inject({ method: 'GET', url: '/api/clinic/attendance?staffId=st-ast01', as: 'u-rec01' })
    expect([other.statusCode, code(other).code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
    const log = await t.inject({ method: 'POST', url: '/api/clinic/attendance', as: 'u-ast01', payload: { staffId: 'st-ast01', date: '2026-08-31', clockIn: '08:00', clockOut: '12:00' } })
    expect([log.statusCode, code(log).code]).toEqual([403, 'ROLE_NOT_PERMITTED'])
  })

  it('a correction names no staff member and carries nothing it does not know', async () => {
    const { t } = api()
    const r = await t.inject({ method: 'POST', url: '/api/clinic/attendance/at-09/correct', as: 'u-mgr01', payload: { staffId: 'st-rec01', date: '2026-09-01', clockIn: '08:00', clockOut: '16:00', reason: 'x' } })
    expect(r.statusCode).toBe(400)
  })
})
