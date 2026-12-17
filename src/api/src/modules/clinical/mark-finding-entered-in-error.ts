/**
 * Rule 15 — `tooth_condition` is append-only. A finding charted by mistake is
 * never deleted (there is no DELETE route; `clinical.api.test.ts` proves it):
 * it is marked `EnteredInError`, stays on the record, and drops off the chart.
 * The record must show what was believed at the time.
 *
 * One `UPDATE`, so no rollback test (`conventions.md` §11).
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { getFinding, markFindingEnteredInError as markRow } from './clinical.repository.js'

export interface MarkFindingDeps {
  input: { findingId: string }
  tx: Transactor
}

export function markFindingEnteredInError({ input, tx }: MarkFindingDeps): { id: string; status: 'EnteredInError' } {
  return tx.write((t) => {
    const finding = getFinding(t, input.findingId)
    if (finding === undefined) throw notFound('NOT_FOUND')
    if (finding.status === 'EnteredInError') throw conflict('FINDING_ENTERED_IN_ERROR')
    markRow(t, finding.id)
    return { id: finding.id, status: 'EnteredInError' }
  })
}
