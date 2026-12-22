/**
 * "Lập hoá đơn": bill a plan for everything it can be billed for today, in one
 * entry — open (or reuse) its draft, add each billable item, and issue it with
 * the steepest discount that applies. The three commands it is made of keep
 * their rules (21–30); one refusal rolls all of it back.
 *
 * An item that cannot be priced yet (no price in force, or no tooth noted on
 * per-tooth work) is left for later rather than blocking the rest; when nothing
 * is left to bill, the first such reason is the refusal, or `INVOICE_NO_LINES`.
 *
 * Runs once per `Idempotency-Key` (`conventions.md` §7).
 */

import type { Transactor } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { ErrorCode } from '../../shared/errors/catalogue.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { addLineWithin } from './add-line.js'
import { chairChoicesFor, draftOfPlan, insertInvoice, linesOf, planForBilling } from './billing.repository.js'
import { deferredToday } from './domain/deferred-work.js'
import type { InvoiceDetail } from './get-invoice.js'
import { billableOf } from './get-plan-billing.js'
import { issueWithin } from './issue-invoice.js'

export interface BillPlanDeps {
  input: { planId: string; idempotencyKey: string }
  tx: Transactor
  clock: Clock
  ids: Ids
}

export function billPlan({ input, tx, clock, ids }: BillPlanDeps): InvoiceDetail {
  const at = clock.now()
  const { planId } = input
  return tx.write((t) =>
    once(t, { command: 'bill-plan', key: input.idempotencyKey, request: { planId }, at }, () => {
      const plan = planForBilling(t, planId)
      if (plan === undefined) throw notFound('NOT_FOUND')
      const today = clinicDateOf(at)
      const billable = billableOf(t, plan, today)
      const ready = billable.filter((b) => b.problem === null && !deferredToday(chairChoicesFor(t, b.procedureId), today))

      const draft = draftOfPlan(t, plan.id)
      if (ready.length === 0 && (draft === undefined || linesOf(t, draft.id).length === 0)) {
        throw unprocessable((billable.find((b) => b.problem !== null)?.problem ?? 'INVOICE_NO_LINES') as ErrorCode)
      }
      const invoiceId = draft?.id ?? ids.next()
      if (draft === undefined) insertInvoice(t, { id: invoiceId, planId: plan.id, patientId: plan.patient_id })
      for (const item of ready) {
        const source = item.sessionId === null
          ? { sessionId: null, procedureId: item.procedureId }
          : { sessionId: item.sessionId, procedureId: null }
        addLineWithin(t, { input: { invoiceId, ...source }, at, ids })
      }
      return issueWithin(t, { invoiceId, voucherCode: null, discountVnd: null, at, ids })
    }),
  )
}
