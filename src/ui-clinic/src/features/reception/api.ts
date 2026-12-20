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
  checkedInBy: string
  appointmentId: string | null
  scheduledAt: string | null
  chair: string | null
  blocking: { reason: string; owner: string; expectedReady: ClinicMoment | null } | null
  waits: OpenWait[]
  /** A booked visit's chair check (S8.1), or null for a walk-in or an unchecked chair. */
  chairReadiness: QueueReadiness | null
  /** The ToChair ticket waiting for an assistant (S8.3), if one was sent. */
  toChair: { id: string; to: string | null; toRole: string | null; sent: ClinicMoment } | null
  /** A new issue still waits on a doctor's assessment (rule 94). */
  newIssuePending: boolean
  /** Doctor or assistant changes waiting for the incoming person (S8.5). */
  staffChanges: PendingStaffChange[]
}

export interface PendingStaffChange {
  id: string
  role: string
  from: string
  to: string
  toUserId: string
  reason: string
  pendingNote: string | null
  requested: ClinicMoment
}

export interface StaffChangeBody {
  role: string
  fromStaffId: string
  toStaffId: string
  reason: string
  pendingNote: string | null
}

/** A ticket waiting for an answer (S8.3). */
export interface PendingHandover {
  id: string
  visitId: string
  kind: string
  patient: string
  chair: string | null
  appointmentTime: string | null
  from: string
  to: string | null
  toRole: string | null
  sent: ClinicMoment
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
  handoverStaff: Array<{ staffId: string; fullName: string; role: string }>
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
  sendToChair: (visitId: string, toUserId: string | null) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${encodeURIComponent(visitId)}/send-to-chair`, jsonBody({ toUserId })),
  newIssue: (visitId: string, body: { detail: string; doctorUserId: string }) =>
    apiFetch<{ waitId: string }>(`/api/clinic/visits/${encodeURIComponent(visitId)}/new-issue`, jsonBody(body)),
  pendingHandovers: () => apiFetch<{ handovers: PendingHandover[] }>('/api/clinic/handovers/pending'),
  acceptHandover: (id: string) =>
    apiFetch<{ visitStatus: string }>(`/api/clinic/handovers/${encodeURIComponent(id)}/accept`, { method: 'POST' }),
  declineHandover: (id: string, reason: string) =>
    apiFetch<{ visitStatus: string }>(`/api/clinic/handovers/${encodeURIComponent(id)}/decline`, jsonBody({ reason })),
  requestStaffChange: (visitId: string, body: StaffChangeBody) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${encodeURIComponent(visitId)}/staff-changes`, jsonBody(body)),
  acceptStaffChange: (id: string) =>
    apiFetch<{ status: string }>(`/api/clinic/staff-changes/${encodeURIComponent(id)}/accept`, { method: 'POST' }),
  declineStaffChange: (id: string, reason: string) =>
    apiFetch<{ status: string }>(`/api/clinic/staff-changes/${encodeURIComponent(id)}/decline`, jsonBody({ reason })),
  resolveWait: (waitId: string, note: string) =>
    apiFetch<{ id: string }>(`/api/clinic/visit-waits/${encodeURIComponent(waitId)}/resolve`, jsonBody({ note })),
}
