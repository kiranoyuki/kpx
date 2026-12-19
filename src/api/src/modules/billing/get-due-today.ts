/**
 * What the desk collects (slice S10, the TT04A collect screen): for the
 * patient on this visit, every bill item still owed — its charge, what
 * payments and deposits already settled on it, and what is left — plus the
 * deposits that can still be applied. Read-only.
 *
 * A line's "left" is capped by what its invoice still owes, shared out in
 * line order, so money paid as a lump before allocations existed is never
 * asked for twice (`domain/funding.ts`).
 */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { sum } from '../../shared/money.js'
import { depositUse, linesForDue, lineFunded, listDepositsOf, payableInvoicesOf, visitBalance, visitPatient } from './deposits.repository.js'
import { depositRemaining, lineCharge, lineOutstanding } from './domain/funding.js'
import { balanceDue } from './domain/settlement.js'
import { legalNumber, settlementFor } from './get-invoice.js'

export interface DueLine {
  id: string
  description: string
  chargeVnd: number
  paidVnd: number
  depositVnd: number
  outstandingVnd: number
  /** Charged at this visit. */
  onThisVisit: boolean
  /** Billed per session: was the work done? Null for a whole procedure billed up front. */
  workDone: boolean | null
}

export interface DueToday {
  visitId: string
  personId: string
  patient: string
  /** What this visit's own charges still owe (`v_visit_balance`). */
  visitBalanceVnd: number
  totalDueVnd: number
  invoices: Array<{ id: string; legalNumber: string | null; plan: string; status: string; balanceDueVnd: number; lines: DueLine[] }>
  deposits: Array<{ id: string; plan: string | null; remainingVnd: number }>
}

export function getDueToday(tx: Transactor, visitId: string): DueToday {
  return tx.read((t) => {
    const who = visitPatient(t, visitId)
    if (who === undefined) throw notFound('NOT_FOUND')

    const invoices = payableInvoicesOf(t, who.patient_id).map((invoice) => {
      const balance = Math.max(0, balanceDue(invoice.total, settlementFor(t, invoice.id)))
      let room = balance
      const lines = linesForDue(t, invoice.id).flatMap((l): DueLine[] => {
        const funded = lineFunded(t, l.id)
        const charge = lineCharge({ lineTotalVnd: l.line_total, discountVnd: l.discount_amount, vatVnd: l.vat_amount })
        const outstanding = lineOutstanding({ chargeVnd: charge, paidVnd: funded.paid, depositVnd: funded.deposit }, room)
        room -= outstanding
        if (outstanding === 0) return []
        return [{
          id: l.id, description: l.description, chargeVnd: charge, paidVnd: funded.paid, depositVnd: funded.deposit,
          outstandingVnd: outstanding, onThisVisit: l.visit_id === visitId,
          workDone: l.has_session === 1 ? l.session_completed_at !== null : null,
        }]
      })
      return {
        id: invoice.id, legalNumber: legalNumber(invoice.invoice_serial, invoice.invoice_number), plan: invoice.plan,
        status: invoice.status, balanceDueVnd: balance, lines,
      }
    }).filter((i) => i.lines.length > 0)

    const deposits = listDepositsOf(t, who.patient_id)
      .map((d) => {
        const use = depositUse(t, d.id)
        return { id: d.id, plan: d.plan, remainingVnd: depositRemaining({ amountVnd: d.amount_vnd, allocatedVnd: use.allocated, refundedVnd: use.refunded }) }
      })
      .filter((d) => d.remainingVnd > 0)

    return {
      visitId,
      personId: who.person_id,
      patient: who.patient,
      visitBalanceVnd: visitBalance(t, visitId),
      totalDueVnd: sum(invoices.flatMap((i) => i.lines.map((l) => l.outstandingVnd))),
      invoices,
      deposits,
    }
  })
}
