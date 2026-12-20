/** Online booking requests, the reception side (slice S17). */

import { apiFetch, jsonBody } from '../../shared/api/client'

export type RequestStatus = 'Pending' | 'Booked' | 'Declined' | 'Withdrawn'
export type Period = 'Morning' | 'Afternoon' | 'Evening'

export interface QueuedRequest {
  id: string
  reference: string
  fullName: string
  phone: string
  email: string | null
  preferredDate: string
  preferredPeriod: Period
  service: string | null
  note: string | null
  status: RequestStatus
  submitted: string
  /** Someone on file with the same phone: a hint, never linked automatically. */
  phoneMatch: { personId: string; name: string } | null
  handled: { by: string; at: string; appointmentId: string | null; declineReason: string | null } | null
}

export interface BookFromRequestBody {
  personId: string | null
  doctorId: string
  chairId: string | null
  assistantId: string | null
  date: string
  time: string
  durationMinutes: number
  type: 'Consultation' | 'Procedure' | 'Followup'
}

const one = (id: string) => `/api/clinic/booking-requests/${encodeURIComponent(id)}`

export const requestsApi = {
  queue: (status: RequestStatus) => apiFetch<{ requests: QueuedRequest[] }>(`/api/clinic/booking-requests?status=${status}`),
  book: (id: string, body: BookFromRequestBody) =>
    apiFetch<{ appointmentId: string; personId: string; scheduledAt: string }>(`${one(id)}/book`, jsonBody(body)),
  decline: (id: string, reason: string) => apiFetch<{ status: string }>(`${one(id)}/decline`, jsonBody({ reason })),
}

/** Where in the day a part-of-the-day starts, to prefill the time. */
export const PERIOD_START: Record<Period, string> = { Morning: '09:00', Afternoon: '14:00', Evening: '17:30' }
