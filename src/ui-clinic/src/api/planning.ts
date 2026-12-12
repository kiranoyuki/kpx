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

export interface TrailEntry {
  id: string
  fromStatus: string | null
  toStatus: string
  decidedByName: string
  decidedAt: string
  reason: string | null
  riskExplained: boolean | null
  note: string | null
}

export interface PlanningOptions {
  services: Array<{ id: string; name: string; requiresMaterialChoice: boolean; pricingBasis: string }>
  materials: Array<{ id: string; serviceCategoryId: string; name: string }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string }>
}

export interface QuotedItem {
  procedureId: string
  sequence: number
  service: string
  material: string | null
  status: string
  plannedSessions: number
  today: boolean
  unitPriceVnd: number | null
  quantity: number
  quantityAssumed: boolean
  vatBasisPoints: number
  amountVnd: number
  dueTodayVnd: number
}

export interface ProposalQuote {
  planStatus: string
  approved: boolean
  paymentMode: 'Upfront' | 'PerSession'
  pricedOn: string
  items: QuotedItem[]
  totalVnd: number
  dueTodayVnd: number
  futureVnd: number
  futureInstallments: Array<{ procedureId: string; index: number; of: number; amountVnd: number }>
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
  trail: (procedureId: string) =>
    apiFetch<{ decisions: TrailEntry[] }>(
      `/api/clinic/procedures/${encodeURIComponent(procedureId)}/decisions`,
    ),
  quote: (planId: string, today: string[]) =>
    apiFetch<ProposalQuote>(
      `/api/clinic/plans/${encodeURIComponent(planId)}/quote?today=${today.map(encodeURIComponent).join(',')}`,
    ),
  createPlan: (body: { personId: string; doctorId: string; title: string; paymentMode: string }) =>
    apiFetch<{ id: string }>('/api/clinic/plans', json(body)),
  propose: (
    planId: string,
    body: { serviceCategoryId: string; materialOptionId: string | null; plannedSessions: number; doctorNote: string | null },
  ) => apiFetch<{ id: string }>(`/api/clinic/plans/${encodeURIComponent(planId)}/procedures`, json(body)),
  decide: (
    procedureId: string,
    body: {
      fromStatus: ProcedureStatus | null
      toStatus: ProcedureStatus
      reason: string | null
      riskExplained: boolean | null
      note: string | null
    },
  ) =>
    apiFetch<{ id: string; procedureStatus: ProcedureStatus }>(
      `/api/clinic/procedures/${encodeURIComponent(procedureId)}/decisions`,
      json(body),
    ),
}

const VND = new Intl.NumberFormat('vi-VN')

/** Display only — the API sends whole đồng and the UI never does arithmetic on it. */
export function formatVnd(amount: number): string {
  return `${VND.format(amount)} ₫`
}
