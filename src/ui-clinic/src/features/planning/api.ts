/**
 * Planning API shapes and calls (slice S4). Types mirror the API's DTOs; the
 * API owns every rule, so nothing here decides one.
 */

import { apiFetch, jsonBody } from '../../shared/api/client'

export type ProcedureStatus =
  | 'Proposed'
  | 'Accepted'
  | 'Declined'
  | 'Scheduled'
  | 'InProgress'
  | 'Completed'
  | 'Skipped'

export interface PlanSummary {
  id: string
  personId: string
  patientName: string
  doctorUserId: string
  doctorName: string
  title: string
  status: string
  paymentMode: 'Upfront' | 'PerSession'
  createdAt: string
  updatedAt: string
}

export interface PlanProcedure {
  id: string
  sequence: number
  service: string
  material: string | null
  isSpecial: boolean
  status: ProcedureStatus
  plannedSessions: number
  doctorNote: string | null
  nextStatuses: ProcedureStatus[]
}

export interface PlanDetail extends PlanSummary {
  procedures: PlanProcedure[]
}

export interface PlanningOptions {
  services: Array<{ id: string; name: string; requiresMaterialChoice: boolean; pricingBasis: string }>
  materials: Array<{ id: string; serviceCategoryId: string; name: string }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string }>
}

export interface Decision {
  id: string
  fromStatus: string | null
  toStatus: string
  decidedByName: string
  decidedAt: string
  reason: string | null
}

export const planningApi = {
  options: () => apiFetch<PlanningOptions>('/api/clinic/planning-options'),
  plans: (personId: string) =>
    apiFetch<{ plans: PlanSummary[] }>(`/api/clinic/patients/${encodeURIComponent(personId)}/plans`),
  plan: (planId: string) => apiFetch<PlanDetail>(`/api/clinic/plans/${encodeURIComponent(planId)}`),
  decisions: (procedureId: string) =>
    apiFetch<{ decisions: Decision[] }>(`/api/clinic/procedures/${encodeURIComponent(procedureId)}/decisions`),
  createPlan: (body: { personId: string; doctorId: string; title: string; paymentMode: string }) =>
    apiFetch<{ id: string }>('/api/clinic/plans', jsonBody(body)),
  propose: (
    planId: string,
    body: { serviceCategoryId: string; materialOptionId: string | null; plannedSessions: number; doctorNote: string | null },
  ) => apiFetch<{ id: string }>(`/api/clinic/plans/${encodeURIComponent(planId)}/procedures`, jsonBody(body)),
  submit: (planId: string, clinicalJustification: string | null) =>
    apiFetch<{ id: string; status: string }>(`/api/clinic/plans/${encodeURIComponent(planId)}/submit`, jsonBody({ clinicalJustification })),
  review: (planId: string, decision: 'Approved' | 'Rejected', reviewNote: string | null) =>
    apiFetch<{ id: string; status: string }>(`/api/clinic/plans/${encodeURIComponent(planId)}/review`, jsonBody({ decision, reviewNote })),
}
