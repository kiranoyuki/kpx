/**
 * Attendance rows (slice S18). `attendance_log` is a working log, not a
 * history: an unpaid shift is closed and corrected in place, and a paid one is
 * never touched again (rule 49).
 */

import type { Tx } from '@kpx/db'

export interface ShiftRow {
  id: string
  staff_id: string
  date: string
  clock_in: string
  clock_out: string | null
  total_minutes: number | null
  payroll_record_id: string | null
  notes: string | null
}

const shifts = (tx: Tx) =>
  tx.qb.selectFrom('attendance_log').select(['id', 'staff_id', 'date', 'clock_in', 'clock_out', 'total_minutes', 'payroll_record_id', 'notes'])

type Staff = { id: string; name: string }

export function staffOfUser(tx: Tx, userId: string): Staff | undefined {
  return tx.get<Staff>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id', 'u.full_name as name']).where('s.user_id', '=', userId),
  )
}

export function staffById(tx: Tx, staffId: string): Staff | undefined {
  return tx.get<Staff>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id', 'u.full_name as name']).where('s.id', '=', staffId),
  )
}

/** Rule 48: the wage in force on a day, the latest rate set on or before it. */
export function wageTypeOn(tx: Tx, staffId: string, date: string): string | undefined {
  return tx.get<{ wage_type: string }>(
    tx.qb.selectFrom('wage_rate').select('wage_type')
      .where('staff_id', '=', staffId).where('effective_from', '<=', date)
      .orderBy('effective_from', 'desc').limit(1),
  )?.wage_type
}

/** Staff whose wage in force on `date` is hourly: the people who clock in. */
export function hourlyStaff(tx: Tx, date: string): Array<{ id: string; name: string }> {
  return tx.all<{ id: string; name: string }>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id', 'u.full_name as name'])
      .where((eb) => eb(
        eb.selectFrom('wage_rate as w').select('w.wage_type')
          .whereRef('w.staff_id', '=', 's.id').where('w.effective_from', '<=', date)
          .orderBy('w.effective_from', 'desc').limit(1),
        '=', 'Hourly'))
      .orderBy('u.full_name'),
  )
}

/**
 * Rule 52: another shift of this person's that shares any minute with
 * `start`–`end`. An open shift runs on until it is closed, and so does an
 * open `end`.
 */
export function overlapping(tx: Tx, staffId: string, start: string, end: string | null, exceptId: string | null): string | undefined {
  let q = shifts(tx).where('staff_id', '=', staffId)
    .where((eb) => eb.or([eb('clock_out', 'is', null), eb('clock_out', '>', start)]))
  if (end !== null) q = q.where('clock_in', '<', end)
  if (exceptId !== null) q = q.where('id', '!=', exceptId)
  return tx.get<ShiftRow>(q.limit(1))?.id
}

export const getShift = (tx: Tx, id: string): ShiftRow | undefined => tx.get<ShiftRow>(shifts(tx).where('id', '=', id))

export const openShiftOf = (tx: Tx, staffId: string): ShiftRow | undefined =>
  tx.get<ShiftRow>(shifts(tx).where('staff_id', '=', staffId).where('clock_out', 'is', null))

export function shiftsBetween(tx: Tx, staffId: string, from: string, to: string): ShiftRow[] {
  return tx.all<ShiftRow>(shifts(tx).where('staff_id', '=', staffId).where('date', '>=', from).where('date', '<=', to).orderBy('clock_in'))
}

export function insertShift(tx: Tx, row: { id: string; staffId: string; clockIn: string; clockOut: string | null; totalMinutes: number | null; notes: string | null }): void {
  tx.run(tx.qb.insertInto('attendance_log').values({
    id: row.id, staff_id: row.staffId, date: row.clockIn.slice(0, 10), clock_in: row.clockIn,
    clock_out: row.clockOut, total_minutes: row.totalMinutes, notes: row.notes,
  }))
}

/** Close or correct an unpaid shift. The `payroll_record_id IS NULL` guard is rule 49's last line. */
export function setShiftTimes(tx: Tx, id: string, times: { clockIn: string; clockOut: string; totalMinutes: number; notes: string | null }): void {
  tx.run(tx.qb.updateTable('attendance_log').set({
    date: times.clockIn.slice(0, 10), clock_in: times.clockIn, clock_out: times.clockOut,
    total_minutes: times.totalMinutes, notes: times.notes,
  }).where('id', '=', id).where('payroll_record_id', 'is', null))
}
