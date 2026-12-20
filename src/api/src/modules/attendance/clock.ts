/**
 * Clocking in and out (slice S18): an hourly staff member records their own
 * shift, at the minute the API's clock reads. Monthly staff do not clock in.
 *
 * | Rule | Code                      | Status | How |
 * |------|---------------------------|--------|-----|
 * | 48   | `ATT_HOURLY_ONLY`         | 422    | the wage in force that day is hourly |
 * | 49   | `ATT_LOCKED_ONCE_SETTLED` | 409    | a shift already in a payroll record is not closed here |
 * | 50   | `ATT_MINUTES_MATCH`       | —      | by construction: `total_minutes` is the gap between the two clocks |
 * | 52   | `ATT_NO_OVERLAP`          | 409    | an open shift runs on until it is closed, so clocking in twice overlaps |
 * | —    | `ATT_NO_OPEN_SHIFT`       | 409    | clocking out with no shift open |
 * | —    | `ATT_SHIFT_TOO_SHORT` / `ATT_SHIFT_TOO_LONG` | 422 | under a minute, or over 16 hours: a forgotten clock-out the manager corrects |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { getShift, insertShift, openShiftOf, overlapping, setShiftTimes, staffOfUser, wageTypeOn } from './attendance.repository.js'
import { dayOfStored, MAX_SHIFT_MINUTES, minutesBetween, storedOf } from './domain/shift.js'
import { shiftView, type ShiftView } from './shift-view.js'

export function clockIn({ tx, clock, ids, actingUserId }: { tx: Transactor; clock: Clock; ids: Ids; actingUserId: string }): ShiftView {
  const at = storedOf(clock.now())
  return tx.write((t) => {
    const staff = staffOfUser(t, actingUserId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (wageTypeOn(t, staff.id, dayOfStored(at)) !== 'Hourly') throw unprocessable('ATT_HOURLY_ONLY')
    if (overlapping(t, staff.id, at, null, null) !== undefined) throw conflict('ATT_NO_OVERLAP')
    const id = ids.next()
    insertShift(t, { id, staffId: staff.id, clockIn: at, clockOut: null, totalMinutes: null, notes: null })
    return shiftView(getShift(t, id) as NonNullable<ReturnType<typeof getShift>>)
  })
}

export function clockOut({ tx, clock, actingUserId }: { tx: Transactor; clock: Clock; actingUserId: string }): ShiftView {
  const at = storedOf(clock.now())
  return tx.write((t) => {
    const staff = staffOfUser(t, actingUserId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    const open = openShiftOf(t, staff.id)
    if (open === undefined) throw conflict('ATT_NO_OPEN_SHIFT')
    if (open.payroll_record_id !== null) throw conflict('ATT_LOCKED_ONCE_SETTLED')
    const minutes = minutesBetween(open.clock_in, at)
    if (minutes < 1) throw unprocessable('ATT_SHIFT_TOO_SHORT')
    if (minutes > MAX_SHIFT_MINUTES) throw unprocessable('ATT_SHIFT_TOO_LONG')
    setShiftTimes(t, open.id, { clockIn: open.clock_in, clockOut: at, totalMinutes: minutes, notes: open.notes })
    return shiftView(getShift(t, open.id) as NonNullable<ReturnType<typeof getShift>>)
  })
}
