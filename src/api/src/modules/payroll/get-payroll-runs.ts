/** Reading pay runs (slice S19.2): a month's runs, and one run with what is settled into it. */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { gather } from './gather.js'
import { monthBounds } from './domain/period.js'
import { paidStaff, payPeriod, runById, runsStarting } from './payroll.repository.js'
import { runOf, summaryOf, type PayRun, type PayRunSummary } from './run-view.js'

export const getPayrollRuns = ({ tx, month }: { tx: Transactor; month: string }): PayRunSummary[] =>
  tx.read((t) => runsStarting(t, monthBounds(month).start).map(summaryOf))

export function getPayrollRun({ tx, id }: { tx: Transactor; id: string }): PayRun {
  return tx.read((t) => {
    const row = runById(t, id)
    if (row === undefined) throw notFound('NOT_FOUND')
    return runOf(t, row)
  })
}

/** Re-gather a draft run (slice S20.1): a shift logged late, or anything else that has arrived since it was opened. */
export function regatherPayrollRun({ tx, id }: { tx: Transactor; id: string }): PayRun {
  return tx.write((t) => {
    const record = payPeriod(t, id)
    if (record === undefined) throw notFound('NOT_FOUND')
    gather(t, record)
    return runOf(t, runById(t, id) as NonNullable<ReturnType<typeof runById>>)
  })
}

/** Who a run can be opened for in `month`: staff with a wage in force by its last day (slice S20.4). */
export const getPaidStaff = ({ tx, month }: { tx: Transactor; month: string }): { staff: { id: string; name: string; role: string }[] } =>
  tx.read((t) => ({ staff: paidStaff(t, monthBounds(month).end) }))
