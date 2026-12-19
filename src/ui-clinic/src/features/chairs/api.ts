/** The chair-readiness endpoints the assistant calls (slice S8.1). */

import { apiFetch, jsonBody } from '../../shared/api/client'
import type { ClinicMoment } from '../reception/api'

export const READINESS_STATUSES = ['Preparing', 'Ready', 'Blocked'] as const

export interface ReadinessCheck {
  id: string
  chair: string | null
  status: string
  checkedBy: string
  checked: ClinicMoment
  blockerReason: string | null
  blockerOwnerId: string | null
  blockerOwner: string | null
  expectedReady: ClinicMoment | null
  ready: ClinicMoment | null
  note: string | null
}

export interface ReadinessBoardEntry {
  appointmentId: string
  time: string
  durationMinutes: number
  appointmentStatus: string
  patient: string
  doctor: string
  chairId: string | null
  chair: string | null
  readiness: ReadinessCheck | null
}

export interface ReadinessBoard {
  date: string
  today: string
  appointments: ReadinessBoardEntry[]
  chairs: Array<{ id: string; code: string }>
}

export interface ReadinessBody {
  chairId: string
  status: string
  blockerReason: string | null
  blockerOwnerId: string | null
  /** Clinic wall time on the appointment's day, `HH:mm`; the API names the instant. */
  expectedTime: string | null
  note: string | null
}

export const chairsApi = {
  board: (date: string | undefined) =>
    apiFetch<ReadinessBoard>(`/api/clinic/chair-readiness${date === undefined ? '' : `?date=${encodeURIComponent(date)}`}`),
  setReadiness: (appointmentId: string, body: ReadinessBody) =>
    apiFetch<{ id: string }>(`/api/clinic/appointments/${encodeURIComponent(appointmentId)}/readiness`, jsonBody(body)),
}

// ---- The at-chair choices (slice S9) ----------------------------------------

export const CHOICES = ['KeepPlan', 'AddNow', 'AnotherDay', 'Considering'] as const
export type Choice = (typeof CHOICES)[number]

export interface ChairChoice {
  id: string
  choice: Choice
  procedureId: string | null
  service: string | null
  quotedAmountVnd: number | null
  patientConsent: boolean
  contactAgreed: boolean
  followUpTaskId: string | null
  decidedBy: string
  decidedAt: string
  note: string | null
}

export interface ChairChoices {
  visitId: string
  patient: string
  status: string
  choices: ChairChoice[]
  procedures: Array<{ id: string; service: string; status: string; plan: string }>
  followUpTasks: Array<{ id: string; title: string }>
}

export interface ChairChoiceBody {
  choice: Choice
  procedureId: string | null
  patientConsent: boolean
  contactAgreed: boolean
  quotedAmountVnd: number | null
  followUpTaskId: string | null
  note: string | null
}

export const choicesApi = {
  get: (visitId: string) => apiFetch<ChairChoices>(`/api/clinic/visits/${encodeURIComponent(visitId)}/chair-choices`),
  record: (visitId: string, body: ChairChoiceBody) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${encodeURIComponent(visitId)}/chair-choices`, jsonBody(body)),
}
