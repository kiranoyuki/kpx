/**
 * Approving a pay run, then paying it (slice S20.2).
 *
 * The manager approves the figures they were shown. In one write, approval
 * gathers anything that has arrived since, recomputes every total from the
 * rows settled into the run, and refuses if what was approved no longer matches
 * them. Then nothing is approved on stale numbers. The checks run in rule order:
 *
 * | Rule | Code                           | Field |
 * |------|--------------------------------|-------|
 * | 66   | `PAYROLL_BASE_PAY_MISMATCH`    | `basePayVnd` |
 * | 67   | `PAYROLL_HOURS_MISMATCH`       | `hoursWorked` |
 * | 68   | `PAYROLL_COMMISSION_MISMATCH`  | `commissionVnd` |
 * | 69   | `PAYROLL_ADJUSTMENTS_MISMATCH` | `creditsVnd` / `debitsVnd` |
 *
 * Once approved, a run never changes (rule 70, `gather.ts`): a correction is a
 * new adjustment, paid by the next run. Paying records the day it was paid.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Totals } from './domain/pay.js'
import { gather } from './gather.js'
import { markApproved, markPaid, payPeriod, runById, runStatus, totalsOf } from './payroll.repository.js'
import { runOf, type PayRun } from './run-view.js'

const CHECKS: ReadonlyArray<[keyof Totals, string]> = [
  ['basePayVnd', 'PAYROLL_BASE_PAY_MISMATCH'],
  ['hoursWorked', 'PAYROLL_HOURS_MISMATCH'],
  ['commissionVnd', 'PAYROLL_COMMISSION_MISMATCH'],
  ['creditsVnd', 'PAYROLL_ADJUSTMENTS_MISMATCH'],
  ['debitsVnd', 'PAYROLL_ADJUSTMENTS_MISMATCH'],
]

export function approvePayrollRun({ id, approved, tx, clock, actingUserId }: { id: string; approved: Totals; tx: Transactor; clock: Clock; actingUserId: string }): PayRun {
  const at = clock.now()
  return tx.write((t) => {
    const record = payPeriod(t, id)
    if (record === undefined) throw notFound('NOT_FOUND')
    gather(t, record)
    const actual = totalsOf(t, record)
    for (const [field, code] of CHECKS) if (approved[field] !== actual[field]) throw unprocessable(code, undefined, field)
    markApproved(t, id, actingUserId, at)
    return runOf(t, runById(t, id) as NonNullable<ReturnType<typeof runById>>)
  })
}

export function payPayrollRun({ id, tx, clock }: { id: string; tx: Transactor; clock: Clock }): PayRun {
  const at = clock.now()
  return tx.write((t) => {
    const status = runStatus(t, id)
    if (status === undefined) throw notFound('NOT_FOUND')
    if (status !== 'Approved') throw unprocessable('PAYROLL_NOT_APPROVED')
    markPaid(t, id, at)
    return runOf(t, runById(t, id) as NonNullable<ReturnType<typeof runById>>)
  })
}
