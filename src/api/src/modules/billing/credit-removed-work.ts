/**
 * An item leaves its plan after it was billed whole (an Upfront plan): the
 * invoice stops charging for it. Called inside the write that skips the item,
 * so the plan and the invoice can never disagree.
 *
 * - On an issued invoice the line stays, as rule 30 has it, and a credit takes
 *   it off (`credit-line.ts`). If the patient already paid, the invoice now
 *   owes them the difference, which a refund pays back.
 * - Sessions already done stay charged: only the share of the ones that will
 *   not happen is credited, by the same split the sessions were valued with.
 * - On a draft the line is simply removed.
 *
 * Nothing happens for work billed by session, which is only ever billed once
 * done, nor for a line somebody already credited by hand.
 *
 * `getRemoval` answers the same figures before anything is written, so the
 * manager sees them in the dialog.
 */

import type { Transactor, Tx } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { isOpenWork } from '../planning/domain/plan-chain.js'
import { percentToBasisPoints } from '../planning/domain/quote.js'
import {
  creditsOn, doneSessionNumbers, getInvoice, linesOf, planForBilling, proceduresOfPlan, procedureWork, wholeCharge, type InvoiceRow, type LineRow,
} from './billing.repository.js'
import { CREDITABLE, writeCredit } from './credit-line.js'
import { creditOf, lineCharge, spreadOverSessions } from './domain/line-pricing.js'
import { balanceDue } from './domain/settlement.js'
import { legalNumber, settlementFor } from './get-invoice.js'
import { removeLineWithin } from './remove-line.js'

interface ChargedWork {
  invoice: InvoiceRow
  line: LineRow
  /** The part of the line, after its discount, that comes off. */
  netVnd: number
}

function chargedWork(t: Tx, procedureId: string): ChargedWork | undefined {
  const charge = wholeCharge(t, procedureId)
  const work = procedureWork(t, procedureId)
  if (charge === undefined || work === undefined || creditsOn(t, charge.id).length > 0) return undefined
  const invoice = getInvoice(t, charge.invoice_id)
  const line = linesOf(t, charge.invoice_id).find((l) => l.id === charge.id)
  if (invoice === undefined || line === undefined) return undefined
  const done = new Set(doneSessionNumbers(t, procedureId))
  const netVnd = spreadOverSessions(line.line_total - line.discount_amount, work.planned_sessions)
    .reduce((left, share, i) => (done.has(i + 1) ? left : left + share), 0)
  return netVnd > 0 ? { invoice, line, netVnd } : undefined
}

export function creditRemovedWork(t: Tx, { procedureId, reason, at, ids }: { procedureId: string; reason: string; at: Instant; ids: Ids }): void {
  const charged = chargedWork(t, procedureId)
  if (charged === undefined) return
  const { invoice, line, netVnd } = charged
  if (invoice.status === 'Draft') removeLineWithin(t, { invoiceId: invoice.id, lineId: line.id })
  else if (CREDITABLE.has(invoice.status)) writeCredit(t, { invoice, line, procedureId, netVnd, reason, at, ids })
}

export interface Removal {
  invoices: Array<{
    id: string
    number: string | null
    /** With VAT. */
    creditVnd: number
    totalVnd: number
    /** Below zero: to give back to the patient. */
    leftVnd: number
  }>
}

/** What removing one item, or cancelling the plan (`procedureId` null), would do to its issued invoices. */
export function getRemoval(tx: Transactor, { planId, procedureId }: { planId: string; procedureId: string | null }): Removal {
  return tx.read((t) => {
    if (planForBilling(t, planId) === undefined) throw notFound('NOT_FOUND')
    const works = proceduresOfPlan(t, planId).filter((w) => (procedureId === null ? isOpenWork(w.status) : w.procedure_id === procedureId))
    if (procedureId !== null && works.length === 0) throw notFound('NOT_FOUND')

    const credits = new Map<string, { invoice: InvoiceRow; creditVnd: number }>()
    for (const work of works) {
      const charged = chargedWork(t, work.procedure_id)
      if (charged === undefined || !CREDITABLE.has(charged.invoice.status)) continue
      const { invoice, line, netVnd } = charged
      const credit = creditOf(netVnd, 0, percentToBasisPoints(line.vat_rate), line.vat_included === 1)
      const before = credits.get(invoice.id)?.creditVnd ?? 0
      credits.set(invoice.id, { invoice, creditVnd: before - lineCharge(credit) })
    }
    return {
      invoices: [...credits.values()].map(({ invoice, creditVnd }) => {
        const totalVnd = invoice.total - creditVnd
        return {
          id: invoice.id, number: legalNumber(invoice.invoice_serial, invoice.invoice_number), creditVnd, totalVnd,
          leftVnd: balanceDue(totalVnd, settlementFor(t, invoice.id)),
        }
      }),
    }
  })
}
