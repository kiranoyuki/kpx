/** The end-of-visit endpoints (slice S11): the checkout read, the desk ticket, follow-ups, close. */

import { apiFetch, jsonBody } from '../../shared/api/client'
import type { ClinicMoment } from '../reception/api'

export const TASK_TYPES = ['PaymentFollowUp', 'UnconfirmedTransfer', 'AfterCareCall', 'LabFollowUp', 'NewTreatmentQuote', 'Other'] as const
export type TaskType = (typeof TASK_TYPES)[number]

export interface DeskHandover {
  id: string
  status: string
  from: string
  to: string | null
  sent: ClinicMoment
  acceptedBy: string | null
  accepted: ClinicMoment | null
  declinedReason: string | null
  actualWorkNote: string
  deferredNote: string | null
  extraWorkNote: string | null
  nextVisitNote: string | null
  followUpNote: string | null
  openTaskOwner: string | null
  openTaskDue: ClinicMoment | null
}

export interface Checkout {
  visitId: string
  patient: string
  status: string
  checkedInBy: string
  leftChair: ClinicMoment | null
  handover: DeskHandover | null
  balance: { chargedVnd: number; paidVnd: number; depositAppliedVnd: number; balanceVnd: number }
  openWaits: Array<{ id: string; reason: string; owner: string }>
  tasks: Array<{ id: string; taskType: string; title: string; owner: string; due: ClinicMoment; status: string }>
  /** Every reason closing would be refused now, as catalogue codes. */
  blockers: string[]
}

export interface DeskNotes {
  actualWorkNote: string
  deferredNote: string | null
  extraWorkNote: string | null
  nextVisitNote: string | null
  followUpNote: string | null
}

export interface FollowUpBody {
  taskType: TaskType
  title: string
  instructions: string | null
  ownerId: string
  /** Clinic wall time: `YYYY-MM-DD` and `HH:MM`. */
  dueDate: string
  dueTime: string
}

const enc = encodeURIComponent

export const checkoutApi = {
  get: (visitId: string) => apiFetch<Checkout>(`/api/clinic/visits/${enc(visitId)}/checkout`),
  sendToDesk: (visitId: string, body: DeskNotes) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${enc(visitId)}/send-to-desk`, jsonBody(body)),
  openTask: (visitId: string, body: FollowUpBody) =>
    apiFetch<{ id: string }>(`/api/clinic/visits/${enc(visitId)}/follow-up-tasks`, jsonBody(body)),
  close: (visitId: string) => apiFetch<{ status: string }>(`/api/clinic/visits/${enc(visitId)}/close`, jsonBody({})),
}
