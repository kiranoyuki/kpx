/**
 * The deposits panel (slice S10): each deposit the patient has made, what was
 * applied to which line, what was refunded, and what remains — the figures
 * `v_deposit_balance` shows, worked out by `domain/funding.ts`.
 */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { instantOfStored, type Instant } from '../../shared/time.js'
import { allocationsOf, depositUse, listDepositsOf, patientOfPerson, refundsOf } from './deposits.repository.js'
import { depositRemaining } from './domain/funding.js'

export interface DepositView {
  id: string
  plan: string | null
  amountVnd: number
  method: string
  receivedAt: Instant
  receivedBy: string
  referenceNumber: string | null
  notes: string | null
  allocatedVnd: number
  refundedVnd: number
  remainingVnd: number
  allocations: Array<{ id: string; amountVnd: number; at: Instant; line: string; invoiceId: string }>
  refunds: Array<{ id: string; amountVnd: number; method: string; reason: string; at: Instant }>
}

export interface PatientDeposits {
  personId: string
  patient: string
  deposits: DepositView[]
}

export function getPatientDeposits(tx: Transactor, personId: string): PatientDeposits {
  return tx.read((t) => {
    const patient = patientOfPerson(t, personId)
    if (patient === undefined) throw notFound('NOT_FOUND')
    const deposits = listDepositsOf(t, patient.id).map((d) => {
      const use = depositUse(t, d.id)
      return {
        id: d.id,
        plan: d.plan,
        amountVnd: d.amount_vnd,
        method: d.method,
        receivedAt: instantOfStored(d.received_at),
        receivedBy: d.received_by,
        referenceNumber: d.reference_number,
        notes: d.notes,
        allocatedVnd: use.allocated,
        refundedVnd: use.refunded,
        remainingVnd: depositRemaining({ amountVnd: d.amount_vnd, allocatedVnd: use.allocated, refundedVnd: use.refunded }),
        allocations: allocationsOf(t, d.id).map((a) => ({
          id: a.id, amountVnd: a.amount_vnd, at: instantOfStored(a.allocated_at), line: a.description, invoiceId: a.invoice_id,
        })),
        refunds: refundsOf(t, d.id).map((r) => ({
          id: r.id, amountVnd: r.amount_vnd, method: r.method, reason: r.reason, at: instantOfStored(r.received_at),
        })),
      }
    })
    return { personId, patient: patient.name, deposits }
  })
}
