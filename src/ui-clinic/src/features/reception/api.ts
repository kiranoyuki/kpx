/** The visit-operations endpoints the reception desk calls (slice S7). */

import { apiFetch, jsonBody } from '../../shared/api/client'

/** An event instant with the clinic day and wall time it fell on, as the API worded it. */
export interface ClinicMoment {
  at: string
  date: string
  time: string
}

export interface QueueEntry {
  visitId: string
  position: number
  patient: string
  phone: string
  source: string
  status: string
  path: string | null
  waitingArea: string | null
  arrived: ClinicMoment
  appointmentId: string | null
  scheduledAt: string | null
  chair: string | null
  blocking: { reason: string; owner: string; expectedReady: ClinicMoment | null } | null
  waits: OpenWait[]
  /** A booked visit's chair check (S8.1), or null for a walk-in or an unchecked chair. */
  chairReadiness: QueueReadiness | null
}

export interface QueueReadiness {
  status: string
  blockerReason: string | null
  blockerOwner: string | null
  expectedReady: ClinicMoment | null
}

export interface OpenWait {
  id: string
  reason: string
  detail: string | null
  owner: string
  started: ClinicMoment
  expectedReady: ClinicMoment | null
  blocksChair: boolean
}

export interface VisitOptions {
  owners: Array<{ id: string; fullName: string; role: string }>
  waitReasons: string[]
}

export interface AddWaitBody {
  reason: string
  detail: string | null
  ownerId: string
  /** Clinic wall time today, `HH:mm`; the API names the instant. */
  expectedTime: string | null
  blocksChair: boolean
}

export interface QueueBoard {
  today: string
  queue: QueueEntry[]
}

export const VISIT_PATHS = ['ExamOnly', 'TreatToday', 'Followup'] as const

export interface OpenVisitBody {
  personId: string
  appointmentId: string | null
  reason: string
  path: string | null
  waitingArea: string | null
  notes: string | null
}

export interface OpenedVisit {
  id: string
  source: 'Booked' | 'WalkIn'
  arrivedAt: string
}

export const receptionApi = {
  queue: () => apiFetch<QueueBoard>('/api/clinic/visit-queue'),
  openVisit: (body: OpenVisitBody) => apiFetch<OpenedVisit>('/api/clinic/visits', jsonBody(body)),
  options: () => apiFetch<VisitOptions>('/api/clinic/visit-options'),
  addWait: (visitId: string, body: AddWaitBody) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${encodeURIComponent(visitId)}/waits`, jsonBody(body)),
  resolveWait: (waitId: string, note: string) =>
    apiFetch<{ id: string }>(`/api/clinic/visit-waits/${encodeURIComponent(waitId)}/resolve`, jsonBody({ note })),
}
