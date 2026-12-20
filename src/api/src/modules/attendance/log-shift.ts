/**
 * The payroll side of attendance (slice S18): the manager or accountant logs
 * a shift from a paper timesheet, or corrects one, in clinic wall time. The
 * total on the sheet must agree with its clock times. A paid shift is never
 * corrected here: the fix is a payroll adjustment (slice S20).
 *
 * | Rule | Code                              | Status | Field          |
 * |------|-----------------------------------|--------|----------------|
 * | 48   | `ATT_HOURLY_ONLY`                 | 422    | `staffId`      |
 * | 49   | `ATT_LOCKED_ONCE_SETTLED`         | 409    | —              |
 * | 50   | `ATT_MINUTES_MATCH`               | 422    | `totalMinutes` (logging) |
 * | 51   | `ATT_MINUTES_MATCH_ON_CORRECTION` | 422    | `totalMinutes` (correcting) |
 * | 52   | `ATT_NO_OVERLAP`                  | 409    | `clockIn`      |
 * | —    | `ATT_SHIFT_ENDS_BEFORE_START`, `ATT_SHIFT_TOO_LONG` | 422 | `clockOut` |
 * | —    | `ATT_CORRECTION_NEEDS_REASON`     | 422    | `reason`       |
 */

import type { Transactor, Tx } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { instantOfSlot, type LocalDate, type LocalTime } from '../../shared/time.js'
import { getShift, insertShift, overlapping, setShiftTimes, staffById, staffOfUser, wageTypeOn } from './attendance.repository.js'
import { dayOfStored, MAX_SHIFT_MINUTES, minutesBetween, storedOf } from './domain/shift.js'
import { shiftView, wallTime, type ShiftView } from './shift-view.js'

export interface ShiftTimes {
  date: LocalDate
  clockIn: LocalTime
  clockOut: LocalTime
  /** The total written on the timesheet, if any: it must match the clocks. */
  totalMinutes: number | null
}

/** The checks a logged and a corrected shift share, in rule order. */
function checked(t: Tx, staffId: string, times: ShiftTimes, exceptId: string | null, matchCode: string) {
  const clockIn = storedOf(instantOfSlot(times.date, times.clockIn))
  const clockOut = storedOf(instantOfSlot(times.date, times.clockOut))
  const minutes = minutesBetween(clockIn, clockOut)
  if (minutes < 1) throw unprocessable('ATT_SHIFT_ENDS_BEFORE_START', undefined, 'clockOut')
  if (minutes > MAX_SHIFT_MINUTES) throw unprocessable('ATT_SHIFT_TOO_LONG', undefined, 'clockOut')
  if (wageTypeOn(t, staffId, dayOfStored(clockIn)) !== 'Hourly') throw unprocessable('ATT_HOURLY_ONLY', undefined, 'staffId')
  if (times.totalMinutes !== null && times.totalMinutes !== minutes) throw unprocessable(matchCode, undefined, 'totalMinutes')
  if (overlapping(t, staffId, clockIn, clockOut, exceptId) !== undefined) throw conflict('ATT_NO_OVERLAP', undefined, 'clockIn')
  return { clockIn, clockOut, minutes }
}

export function logShift({ input, tx, ids }: {
  input: ShiftTimes & { staffId: string; notes: string | null }
  tx: Transactor
  ids: Ids
}): ShiftView {
  return tx.write((t) => {
    if (staffById(t, input.staffId) === undefined) throw notFound('NOT_FOUND')
    const { clockIn, clockOut, minutes } = checked(t, input.staffId, input, null, 'ATT_MINUTES_MATCH')
    const id = ids.next()
    insertShift(t, { id, staffId: input.staffId, clockIn, clockOut, totalMinutes: minutes, notes: input.notes })
    return shiftView(getShift(t, id) as NonNullable<ReturnType<typeof getShift>>)
  })
}

export function correctShift({ shiftId, input, tx, actingUserId }: {
  shiftId: string
  input: ShiftTimes & { reason: string }
  tx: Transactor
  actingUserId: string
}): ShiftView {
  const reason = input.reason.trim()
  if (reason === '') throw unprocessable('ATT_CORRECTION_NEEDS_REASON', undefined, 'reason')
  return tx.write((t) => {
    const shift = getShift(t, shiftId)
    if (shift === undefined) throw notFound('NOT_FOUND')
    if (shift.payroll_record_id !== null) throw conflict('ATT_LOCKED_ONCE_SETTLED')
    const { clockIn, clockOut, minutes } = checked(t, shift.staff_id, input, shift.id, 'ATT_MINUTES_MATCH_ON_CORRECTION')
    // The log has no "corrected by" column, so the note keeps who, why and what it was.
    const was = `${wallTime(shift.clock_in)}–${shift.clock_out === null ? 'open' : wallTime(shift.clock_out)}`
    const by = staffOfUser(t, actingUserId)?.name ?? actingUserId
    setShiftTimes(t, shift.id, { clockIn, clockOut, totalMinutes: minutes, notes: `Corrected by ${by}: ${reason} (was ${was})` })
    return shiftView(getShift(t, shift.id) as NonNullable<ReturnType<typeof getShift>>)
  })
}
