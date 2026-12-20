/** Commission and pay runs (slice S19), for the payroll side. Money in whole đồng. */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface CommissionLine {
  id: string
  earnedOn: string
  sessionId: string | null
  work: string | null
  rule: { id: string; type: string; value: number; scope: 'contract' | 'category' | 'role' }
  baseVnd: number
  amountVnd: number
  settled: boolean
}

export interface Commission {
  staff: { id: string; name: string }
  month: string
  entries: CommissionLine[]
  totalVnd: number
}

export interface PayRunSummary {
  id: string
  staff: { id: string; name: string }
  periodStart: string
  periodEnd: string
  status: string
  commissionVnd: number
  netPayVnd: number
}

const q = encodeURIComponent

export const commissionApi = {
  staff: () => apiFetch<{ staff: Array<{ id: string; name: string; role: string }> }>('/api/clinic/commission/staff'),
  month: (staffId: string, month: string) => apiFetch<Commission>(`/api/clinic/commission?staffId=${q(staffId)}&month=${q(month)}`),
  runs: (month: string) => apiFetch<PayRunSummary[]>(`/api/clinic/payroll/runs?month=${q(month)}`),
  openRun: (staffId: string, month: string) => apiFetch<PayRunSummary>('/api/clinic/payroll/runs', jsonBody({ staffId, month })),
}
