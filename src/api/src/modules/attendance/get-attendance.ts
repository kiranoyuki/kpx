/** Reading attendance (slice S18): a month of one person's shifts, and who clocks in. */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import { hourlyStaff, openShiftOf, shiftsBetween, staffById, staffOfUser, wageTypeOn } from './attendance.repository.js'
import { shiftView, type ShiftView } from './shift-view.js'

export interface Attendance {
  staff: { id: string; name: string }
  month: string
  /** On an hourly wage today: only then does this person clock in (rule 48). */
  hourly: boolean
  open: ShiftView | null
  shifts: ShiftView[]
  totalMinutes: number
}

function monthOf(t: Tx, staff: { id: string; name: string }, month: string, today: string): Attendance {
  const shifts = shiftsBetween(t, staff.id, `${month}-01`, `${month}-31`).map(shiftView)
  const open = openShiftOf(t, staff.id)
  return {
    staff,
    month,
    hourly: wageTypeOn(t, staff.id, today) === 'Hourly',
    open: open === undefined ? null : shiftView(open),
    shifts,
    totalMinutes: shifts.reduce((sum, s) => sum + (s.totalMinutes ?? 0), 0),
  }
}

export function getMyAttendance({ tx, clock, actingUserId, month }: { tx: Transactor; clock: Clock; actingUserId: string; month: string | null }): Attendance {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    const staff = staffOfUser(t, actingUserId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    return monthOf(t, staff, month ?? today.slice(0, 7), today)
  })
}

export function getStaffAttendance({ tx, clock, staffId, month }: { tx: Transactor; clock: Clock; staffId: string; month: string | null }): Attendance {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    const staff = staffById(t, staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    return monthOf(t, staff, month ?? today.slice(0, 7), today)
  })
}

export function getHourlyStaff({ tx, clock }: { tx: Transactor; clock: Clock }): { staff: Array<{ id: string; name: string }> } {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => ({ staff: hourlyStaff(t, today) }))
}
