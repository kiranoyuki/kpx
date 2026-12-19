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
}
