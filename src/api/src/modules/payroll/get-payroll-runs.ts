/** Reading pay runs (slice S19.2): a month's runs, and one run with its commission. */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { monthBounds } from './domain/period.js'
import { runById, runsStarting } from './payroll.repository.js'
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
