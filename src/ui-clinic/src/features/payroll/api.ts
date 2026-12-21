/** Pay runs, adjustments and the receptionist KPI (slice S20), for the payroll side. Money in whole đồng. */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface Figures {
  hoursWorked: number
  basePayVnd: number
  commissionVnd: number
  creditsVnd: number
  debitsVnd: number
}

export interface PayRunSummary extends Figures {
  id: string
  staff: { id: string; name: string }
  periodStart: string
  periodEnd: string
  status: 'Draft' | 'Approved' | 'Paid'
  approvedBy: string | null
  approvedByName: string | null
  approvedAt: string | null
  paidAt: string | null
  netPayVnd: number
}

export interface PayRun extends PayRunSummary {
  commission: Array<{ id: string; earnedOn: string; sessionId: string | null; source: string; amountVnd: number }>
  shifts: Array<{ id: string; date: string; minutes: number }>
  adjustments: Array<{ id: string; raisedOn: string; direction: 'Credit' | 'Debit'; amountVnd: number; reason: string }>
}

export interface AdjustmentInput {
  staffId: string
  direction: 'Credit' | 'Debit'
  amountVnd: number
  reason: string
}

export interface ReceptionistKpi {
  staff: { id: string; name: string }
  followUpsBooked: number
  followUpsCompleted: number
  patientsRegistered: number
  firstVisitsCompleted: number
  bountiesVnd: number
}

const q = encodeURIComponent
const post = <T>(url: string, body?: unknown) => apiFetch<T>(url, body === undefined ? { method: 'POST' } : jsonBody(body))

export const payrollApi = {
  staff: (month: string) => apiFetch<{ staff: Array<{ id: string; name: string; role: string }> }>(`/api/clinic/payroll/staff?month=${q(month)}`),
  runs: (month: string) => apiFetch<PayRunSummary[]>(`/api/clinic/payroll/runs?month=${q(month)}`),
  run: (id: string) => apiFetch<PayRun>(`/api/clinic/payroll/runs/${q(id)}`),
  open: (staffId: string, month: string) => post<PayRun>('/api/clinic/payroll/runs', { staffId, month }),
  gather: (id: string) => post<PayRun>(`/api/clinic/payroll/runs/${q(id)}/gather`),
  approve: (id: string, shown: Figures) => post<PayRun>(`/api/clinic/payroll/runs/${q(id)}/approve`, shown),
  pay: (id: string) => post<PayRun>(`/api/clinic/payroll/runs/${q(id)}/pay`),
  adjust: (input: AdjustmentInput) => post<{ id: string; payRunId: string | null }>('/api/clinic/payroll/adjustments', input),
  kpi: (month: string) => apiFetch<ReceptionistKpi[]>(`/api/clinic/payroll/receptionist-kpi?month=${q(month)}`),
}

/** The figures a run shows: what the manager approves. */
export const figuresOf = (r: Figures): Figures => ({
  hoursWorked: r.hoursWorked, basePayVnd: r.basePayVnd, commissionVnd: r.commissionVnd, creditsVnd: r.creditsVnd, debitsVnd: r.debitsVnd,
})
