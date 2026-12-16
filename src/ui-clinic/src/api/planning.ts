/**
 * Planning API shapes and calls (slice S4). Types mirror the API's DTOs; the
 * API owns every rule, so nothing here decides one.
 */

import { apiFetch } from './client'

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
  doctorName: string
  title: string
  status: string
  paymentMode: 'Upfront' | 'PerSession'
  createdAt: string
}

export interface PlanProcedure {
  id: string
  sequence: number
  service: string
  material: string | null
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

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const planningApi = {
  options: () => apiFetch<PlanningOptions>('/api/clinic/planning-options'),
  plans: (personId: string) =>
    apiFetch<{ plans: PlanSummary[] }>(`/api/clinic/patients/${encodeURIComponent(personId)}/plans`),
  plan: (planId: string) => apiFetch<PlanDetail>(`/api/clinic/plans/${encodeURIComponent(planId)}`),
  createPlan: (body: { personId: string; doctorId: string; title: string; paymentMode: string }) =>
    apiFetch<{ id: string }>('/api/clinic/plans', json(body)),
  propose: (
    planId: string,
    body: { serviceCategoryId: string; materialOptionId: string | null; plannedSessions: number; doctorNote: string | null },
  ) => apiFetch<{ id: string }>(`/api/clinic/plans/${encodeURIComponent(planId)}/procedures`, json(body)),
}
