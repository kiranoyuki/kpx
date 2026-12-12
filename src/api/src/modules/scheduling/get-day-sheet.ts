/**
 * The day sheet: one date's appointments, ids and labels together.
 *
 * A simple projection (`conventions.md` §2) — `v_day_sheet` carries no id, so
 * this read is its own query (`api-plan.md` §3 supersession); it decides no
 * rule. Ordered by start time, then chair display order — the view's order,
 * plus the ids a client needs to act on a row.
 */

import type { Transactor } from '@kpx/db'

import { daySheet, type DaySheetRow } from './scheduling.repository.js'

export interface DaySheetEntry {
  id: string
  personId: string
  personName: string
  doctorId: string
  doctorName: string
  chairId: string | null
  /** Null when no chair is assigned yet; the UI renders that, not this. */
  chairCode: string | null
  assistantId: string | null
  assistantName: string | null
  /** Clinic-local slot as stored: `YYYY-MM-DD HH:MM:00`. */
  scheduledAt: string
  date: string
  /** `HH:MM`, as written in the stored slot. */
  time: string
  durationMinutes: number
  type: string
  status: string
  bookingChannel: string
  notes: string | null
}

export interface GetDaySheetDeps {
  tx: Transactor
  /** Clinic-local calendar day, `YYYY-MM-DD`. */
  date: string
}

function toEntry(row: DaySheetRow): DaySheetEntry {
  return {
    id: row.id,
    personId: row.person_id,
    personName: row.person_name,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    chairId: row.chair_id,
    chairCode: row.chair_code,
    assistantId: row.assistant_id,
    assistantName: row.assistant_name,
    scheduledAt: row.scheduled_at,
    date: row.scheduled_at.slice(0, 10),
    time: row.scheduled_at.slice(11, 16),
    durationMinutes: row.duration_minutes,
    type: row.type,
    status: row.status,
    bookingChannel: row.booking_channel,
    notes: row.notes,
  }
}

export function getDaySheet({ tx, date }: GetDaySheetDeps): DaySheetEntry[] {
  return tx.read((t) => daySheet(t, date).map(toEntry))
}
