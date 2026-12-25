/** Which empty times on the calendar can be pressed, and what pressing one fills in. */

import { minutesOf, timeOf } from '../../shared/desk/format'
import type { CalendarDay } from './useAppointmentForms'

/** The hours the calendar draws. */
export const OPENS = 8 * 60
export const CLOSES = 18 * 60
/** Times are pressed by the quarter hour, the step the free-slot suggestion uses. */
export const STEP = 15
const USUAL_MINUTES = 60

type Day = Pick<CalendarDay, 'date' | 'today' | 'now' | 'roster' | 'appointments'>

export interface PickedSlot {
  date: string
  time: string
  minutes: number
  chairId: string | null
  /** Undefined when nobody is working and free then. */
  doctorId: string | undefined
}

const startOf = (a: { time: string }): number => minutesOf(a.time)
const endOf = (a: { time: string; durationMinutes: number }): number => minutesOf(a.time) + a.durationMinutes

/** Minutes until the next of these bookings after `at`; none while one is under way. */
function gapAfter(at: number, booked: Day['appointments']): number {
  if (booked.some((a) => startOf(a) <= at && at < endOf(a))) return 0
  return Math.min(...booked.filter((a) => startOf(a) > at).map((a) => startOf(a) - at), Infinity)
}

/** How much of the day's grid has gone by, in minutes since midnight. */
export function goneUntil(day: Pick<Day, 'date' | 'today' | 'now'>): number {
  if (day.date !== day.today) return day.date < day.today ? CLOSES : OPENS
  return Math.min(Math.max(minutesOf(day.now), OPENS), CLOSES)
}

/** The quarter hours of this chair that are still ahead and wholly free. */
export function freeTimes(day: Day, chairId: string | null): number[] {
  const booked = day.appointments.filter((a) => a.chairId === chairId)
  const from = goneUntil(day)
  return Array.from({ length: (CLOSES - OPENS) / STEP }, (_, i) => OPENS + i * STEP)
    .filter((at) => at >= from && gapAfter(at, booked) >= STEP)
}

/**
 * An hour, or what is left before the chair's or the doctor's next booking. The
 * doctor is the one on shift who is free the longest. A suggestion like
 * `/desk/free-slot`: booking checks its own rules.
 */
export function slotAt(day: Day, chairId: string | null, at: number): PickedSlot {
  const room = Math.min(USUAL_MINUTES, CLOSES - at, gapAfter(at, day.appointments.filter((a) => a.chairId === chairId)))
  const best = day.roster
    .filter((r) => minutesOf(r.from) <= at)
    .map((r) => ({ doctorId: r.doctorId, minutes: Math.min(room, minutesOf(r.until) - at, gapAfter(at, day.appointments.filter((a) => a.doctorId === r.doctorId))) }))
    .filter((x) => x.minutes >= STEP)
    .sort((a, b) => b.minutes - a.minutes)[0]
  return { date: day.date, time: timeOf(at), chairId, minutes: best?.minutes ?? room, doctorId: best?.doctorId }
}
