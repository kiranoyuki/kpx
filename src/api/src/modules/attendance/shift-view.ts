/** How a shift leaves the API (slice S18): clinic wall time, as staff read a timesheet. */

import { clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'
import type { ShiftRow } from './attendance.repository.js'

export interface ShiftView {
  id: string
  date: string
  clockIn: string
  clockOut: string | null
  totalMinutes: number | null
  /** Settled into a payroll record: no longer changed here (rule 49). */
  paid: boolean
  notes: string | null
}

export const wallTime = (stored: string): string => clinicTimeOf(instantOfStored(stored))

export function shiftView(row: ShiftRow): ShiftView {
  return {
    id: row.id,
    date: clinicDateOf(instantOfStored(row.clock_in)),
    clockIn: wallTime(row.clock_in),
    clockOut: row.clock_out === null ? null : wallTime(row.clock_out),
    totalMinutes: row.total_minutes === null ? null : Number(row.total_minutes),
    paid: row.payroll_record_id !== null,
    notes: row.notes,
  }
}
