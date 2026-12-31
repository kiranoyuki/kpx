/** "Lịch hẹn": one day by chair, with the week around it counted, and who is rostered. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { addDays, clinicDateOf, clinicTimeOf, weekdayOf, type LocalDate } from '../../shared/time.js'
import { vietnameseName } from '../services/domain/names.js'
import { allChairs } from '../scheduling/chairs.repository.js'
import { appointmentsBetween, rosterOn, type AppointmentRow } from './desk.repository.js'

export interface AppointmentView {
  id: string
  personId: string
  patient: string
  date: string
  time: string
  durationMinutes: number
  status: string
  chairId: string | null
  chair: string | null
  doctorId: string
  doctor: string
  assistantId: string | null
  assistant: string | null
  notes: string | null
  service: string | null
  serviceVi: string | null
  planId: string | null
  /** The patient has already come in for it. */
  arrived: boolean
  /** As stored: what a change must send back to prove nobody moved it since (rule 132). */
  scheduledAt: string
}

export function toAppointment(a: AppointmentRow): AppointmentView {
  return {
    id: a.id, personId: a.person_id, patient: a.patient, date: a.scheduled_at.slice(0, 10), time: a.scheduled_at.slice(11, 16),
    durationMinutes: a.duration_minutes, status: a.status, chairId: a.chair_id, chair: a.chair, doctorId: a.doctor_id, doctor: a.doctor,
    assistantId: a.assistant_id, assistant: a.assistant, notes: a.notes, service: a.service, serviceVi: vietnameseName(a.service_description),
    planId: a.plan_id, arrived: a.visit_id !== null, scheduledAt: a.scheduled_at,
  }
}

export interface Calendar {
  today: string
  now: string
  date: string
  week: Array<{ date: string; appointments: number }>
  /** By name. A removed chair (`Retired`) is only there on a day it has bookings. */
  chairs: Array<{ id: string; code: string; status: string }>
  roster: Array<{ doctorId: string; doctor: string; from: string; until: string }>
  appointments: AppointmentView[]
}

const OFF = new Set(['Cancelled', 'NoShow'])

export function getCalendar(tx: Transactor, clock: Clock, day: LocalDate | null): Calendar {
  const now = clock.now()
  const today = clinicDateOf(now)
  const date = day ?? today
  const monday = addDays(date, -((weekdayOf(date) + 6) % 7))
  return tx.read((t) => {
    const week = appointmentsBetween(t, monday, addDays(monday, 7)).filter((a) => !OFF.has(a.status))
    const booked = week.filter((a) => a.scheduled_at.startsWith(date))
    return {
      today, now: clinicTimeOf(now), date,
      week: Array.from({ length: 7 }, (_, i) => {
        const d = addDays(monday, i)
        return { date: d, appointments: week.filter((a) => a.scheduled_at.startsWith(d)).length }
      }),
      chairs: allChairs(t).filter((c) => c.status !== 'Retired' || booked.some((a) => a.chair_id === c.id)),
      roster: rosterOn(t, date, weekdayOf(date)).map((r) => ({ doctorId: r.doctor_id, doctor: r.doctor, from: r.start_time, until: r.end_time })),
      appointments: booked.map(toAppointment),
    }
  })
}
