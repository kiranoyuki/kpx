/**
 * Open a draft invoice on a treatment plan. A draft has no legal number — it is
 * not yet an invoice — and carries no lines until the desk adds them.
 *
 * | Rule | Code                   | Field    | Status |
 * |------|------------------------|----------|--------|
 * | —    | `INVOICE_DRAFT_EXISTS` | `planId` | 409    |
 *
 * One draft per plan at a time, so two people cannot build two bills for the
 * same work. A long course is billed in stages: the next draft opens once
 * this one is issued.
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { draftOfPlan, insertInvoice, planForBilling } from './billing.repository.js'
import { getInvoiceDetail, type InvoiceDetail } from './get-invoice.js'

export interface OpenInvoiceDeps {
  input: { planId: string }
  tx: Transactor
  ids: Ids
}

export function openInvoice({ input, tx, ids }: OpenInvoiceDeps): InvoiceDetail {
  return tx.write((t) => {
    const plan = planForBilling(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    if (draftOfPlan(t, plan.id) !== undefined) throw conflict('INVOICE_DRAFT_EXISTS', undefined, 'planId')

    const id = ids.next()
    insertInvoice(t, { id, planId: plan.id, patientId: plan.patient_id })
    const detail = getInvoiceDetail(t, id)
    if (detail === undefined) throw notFound('NOT_FOUND')
    return detail
  })
}
