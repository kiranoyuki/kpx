/**
 * The nearest slot a booking form can offer: a rostered doctor, an available
 * chair, and neither they nor the patient busy (the clashes rules 1, 2 and 6
 * would refuse). A suggestion only — nothing is held, any other slot may be
 * typed, and booking checks its own rules again.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { addDays, addMinutes, clinicDateOf, clinicTimeOf, toLocalTime, weekdayOf, type LocalDate } from '../../shared/time.js'
import { chairsInUse } from '../scheduling/chairs.repository.js'
import { appointmentsBetween, rosterOn } from './desk.repository.js'

export interface FreeSlotInput {
  /** `staff_profile.id` */
  doctorId: string
  durationMinutes: number
  from: LocalDate | null
  personId: string | null
}

export interface FreeSlot {
  date: string
  time: string
  chairId: string | null
}

const STEP = 15
const DAYS_AHEAD = 30
const OFF = new Set(['Cancelled', 'NoShow'])
const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function getFreeSlot(tx: Transactor, clock: Clock, input: FreeSlotInput): FreeSlot {
  const now = clock.now()
  const today = clinicDateOf(now)
  const first = input.from === null || input.from < today ? today : input.from
  return tx.read((t) => {
    const usable = chairsInUse(t).filter((c) => c.status === 'Available')
    for (let i = 0; i < DAYS_AHEAD; i += 1) {
      const date = addDays(first, i)
      const windows = rosterOn(t, date, weekdayOf(date)).filter((r) => r.doctor_id === input.doctorId)
      if (windows.length === 0) continue
      const busy = appointmentsBetween(t, date, addDays(date, 1)).filter((a) => !OFF.has(a.status))
        .map((a) => ({ a, start: minutes(a.scheduled_at.slice(11, 16)), end: minutes(a.scheduled_at.slice(11, 16)) + a.duration_minutes }))
      const earliest = date === today ? minutes(clinicTimeOf(now)) : 0
      for (const w of windows.sort((x, y) => (x.start_time < y.start_time ? -1 : 1))) {
        const start = Math.ceil(Math.max(minutes(w.start_time), earliest) / STEP) * STEP
        for (let m = start; m + input.durationMinutes <= minutes(w.end_time); m += STEP) {
          const clash = busy.filter((b) => b.start < m + input.durationMinutes && m < b.end).map((b) => b.a)
          if (clash.some((a) => a.doctor_id === input.doctorId || a.person_id === input.personId)) continue
          const chair = usable.find((c) => !clash.some((a) => a.chair_id === c.id))
          if (chair !== undefined) return { date, time: addMinutes(toLocalTime('00:00'), m), chairId: chair.id }
        }
      }
    }
    return { date: first === today ? addDays(first, 1) : first, time: '09:00', chairId: null }
  })
}
