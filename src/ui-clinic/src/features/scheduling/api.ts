/** The scheduling endpoints the clinic app calls (slices S2, S3). */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface DaySheetEntry {
  id: string
  personId: string
  personName: string
  doctorId: string
  doctorName: string
  chairId: string | null
  chairCode: string | null
  scheduledAt: string
  time: string
  durationMinutes: number
  type: string
  status: string
}

export interface SchedulingOptions {
  chairs: Array<{ id: string; code: string; status: string; bookable: boolean }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string; bookable: boolean }>
  assistants: Array<{ id: string; fullName: string; employmentStatus: string; bookable: boolean }>
}

export interface BookedAppointment {
  id: string
  scheduledAt: string
  date: string
  time: string
}

export interface AppointmentChange {
  id: string
  changeType: string
  previousScheduledAt: string | null
  newScheduledAt: string | null
  previousChairCode: string | null
  newChairCode: string | null
  reason: string | null
  chairReleased: boolean
  capacityChecked: boolean | null
  capacityCheckedByName: string | null
  changedByName: string
  changedAt: string
}

export type ChangeMode = 'reschedule' | 'cancel' | 'late-arrival' | 'chair-change' | 'no-show'

export interface BookAppointmentBody {
  personId: string
  doctorId: string
  chairId: string | null
  assistantId: string | null
  date: string
  time: string
  durationMinutes: number
  type: string
  notes: string | null
}

const appointment = (id: string) => `/api/clinic/appointments/${encodeURIComponent(id)}`

export const schedulingApi = {
  options: () => apiFetch<SchedulingOptions>('/api/clinic/scheduling-options'),
  daySheet: (date: string) =>
    apiFetch<{ appointments: DaySheetEntry[] }>(`/api/clinic/day-sheet?date=${encodeURIComponent(date)}`),
  book: (body: BookAppointmentBody) =>
    apiFetch<BookedAppointment>('/api/clinic/appointments', jsonBody(body)),
  changes: (id: string) => apiFetch<{ changes: AppointmentChange[] }>(`${appointment(id)}/changes`),
  change: (id: string, mode: ChangeMode, body: object) =>
    apiFetch<unknown>(`${appointment(id)}/${mode}`, jsonBody(body)),
}
