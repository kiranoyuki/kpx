/** The collect screen's endpoints (slice S10): the due list, payments per item, deposits. */

import { apiFetch, jsonBody } from '../../shared/api/client'
import type { PaymentMethod, Timing } from '../billing/api'

export interface DueLine {
  id: string
  description: string
  chargeVnd: number
  paidVnd: number
  depositVnd: number
  outstandingVnd: number
  onThisVisit: boolean
  workDone: boolean | null
}

export interface DueInvoice {
  id: string
  legalNumber: string | null
  plan: string
  status: string
  balanceDueVnd: number
  lines: DueLine[]
}

export interface DueToday {
  visitId: string
  personId: string
  patient: string
  visitBalanceVnd: number
  totalDueVnd: number
  invoices: DueInvoice[]
  deposits: Array<{ id: string; plan: string | null; remainingVnd: number }>
}

export interface Deposit {
  id: string
  plan: string | null
  amountVnd: number
  method: string
  receivedAt: string
  receivedBy: string
  notes: string | null
  allocatedVnd: number
  refundedVnd: number
  remainingVnd: number
  allocations: Array<{ id: string; amountVnd: number; at: string; line: string }>
  refunds: Array<{ id: string; amountVnd: number; reason: string; at: string }>
}

export interface Collection {
  amountVnd: number
  method: PaymentMethod
  timing: Timing
  visitId: string
  referenceNumber: string | null
  allocations: Array<{ invoiceLineId: string; amountVnd: number }>
}

const enc = encodeURIComponent

function withKey<T>(path: string, body: unknown, key: string): Promise<T> {
  const init = jsonBody(body)
  return apiFetch<T>(path, { ...init, headers: { ...(init.headers as Record<string, string>), 'Idempotency-Key': key } })
}

export const collectApi = {
  due: (visitId: string) => apiFetch<DueToday>(`/api/clinic/visits/${enc(visitId)}/due`),
  deposits: (personId: string) => apiFetch<{ deposits: Deposit[] }>(`/api/clinic/patients/${enc(personId)}/deposits`),
  collect: (invoiceId: string, body: Collection, key: string) =>
    withKey<{ status: string; legalNumber: string | null }>(`/api/clinic/invoices/${enc(invoiceId)}/payments`, { ...body, notes: null }, key),
  takeDeposit: (personId: string, body: { amountVnd: number; method: PaymentMethod; notes: string | null }, key: string) =>
    withKey<{ id: string }>(`/api/clinic/patients/${enc(personId)}/deposits`, body, key),
  applyDeposit: (depositId: string, body: { invoiceLineId: string; amountVnd: number }, key: string) =>
    withKey<{ invoiceStatus: string }>(`/api/clinic/deposits/${enc(depositId)}/allocations`, body, key),
  refundDeposit: (depositId: string, body: { amountVnd: number; method: PaymentMethod; reason: string }, key: string) =>
    withKey<{ id: string }>(`/api/clinic/deposits/${enc(depositId)}/refunds`, body, key),
}
