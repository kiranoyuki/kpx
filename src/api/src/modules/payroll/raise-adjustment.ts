/**
 * Raising a pay adjustment (slice S20.1): a credit or a debit to one staff
 * member's pay, with the reason. If a draft run already covers today, it joins
 * that run as it is written (rules 44/45) and the run's totals follow;
 * otherwise it waits for the next run to gather it.
 *
 * Adjustments are history: none is ever edited or withdrawn (rule 43). A
 * wrong one is put right by raising its opposite.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { staffRole } from '../commission/commission.repository.js'
import { draftPeriodCovering, exists, insertAdjustment, refreshTotals } from './payroll.repository.js'
import { checkAdjustmentSettlement } from './settle-adjustment.js'

export interface RaiseAdjustmentInput {
  staffId: string
  direction: 'Credit' | 'Debit'
  amountVnd: number
  reason: string
  relatedCommissionEntryId: string | null
  relatedInvoiceId: string | null
  relatedFailureId: string | null
}

export interface RaisedAdjustment {
  id: string
  staffId: string
  direction: string
  amountVnd: number
  reason: string
  payRunId: string | null
}

export function raiseAdjustment({ input, tx, clock, ids, actingUserId }: { input: RaiseAdjustmentInput; tx: Transactor; clock: Clock; ids: Ids; actingUserId: string }): RaisedAdjustment {
  const at = clock.now()
  return tx.write((t) => {
    if (staffRole(t, input.staffId) === undefined) throw notFound('NOT_FOUND')
    const links = [
      ['commission_entry', input.relatedCommissionEntryId, 'relatedCommissionEntryId'],
      ['invoice', input.relatedInvoiceId, 'relatedInvoiceId'],
      ['treatment_failure', input.relatedFailureId, 'relatedFailureId'],
    ] as const
    for (const [table, id, field] of links) if (id !== null && !exists(t, table, id)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)

    const open = draftPeriodCovering(t, input.staffId, clinicDateOf(at))
    if (open !== undefined) checkAdjustmentSettlement({ staffId: input.staffId, createdAt: at }, open, 'insert')
    const id = ids.next()
    insertAdjustment(t, { id, ...input, payrollRecordId: open?.id ?? null, createdBy: actingUserId, createdAt: at })
    if (open !== undefined) refreshTotals(t, open.id)
    return { id, staffId: input.staffId, direction: input.direction, amountVnd: input.amountVnd, reason: input.reason, payRunId: open?.id ?? null }
  })
}
