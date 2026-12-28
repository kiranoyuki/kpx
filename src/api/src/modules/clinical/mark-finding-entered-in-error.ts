/**
 * Rule 15 — `tooth_condition` is append-only. A finding charted by mistake is
 * never deleted (there is no DELETE route; `clinical.api.test.ts` proves it):
 * it is marked `EnteredInError`, stays on the record, and drops off the chart.
 * The record must show what was believed at the time. So on a clinical record
 * that a later one took over from, nothing is marked any more (`RECORD_NOT_IN_USE`).
 *
 * The mark and its trail row (rule 127) share one `write()`; the rollback
 * test in `clinical-trail.test.ts` proves a failed trail row leaves the
 * finding as it was.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import { getFinding, markFindingEnteredInError as markRow } from './clinical.repository.js'
import { describeFinding } from './record-findings.js'
import { mustBeInUse } from './record-in-use.js'

export interface MarkFindingDeps {
  /** `reason`: what was wrong, kept on the trail row. Optional. */
  input: { findingId: string; reason?: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever marks it — the trail's `recorded_by`. */
  actingUserId: string
}

export function markFindingEnteredInError({
  input,
  tx,
  clock,
  ids,
  actingUserId,
}: MarkFindingDeps): { id: string; status: 'EnteredInError' } {
  return tx.write((t) => {
    const finding = getFinding(t, input.findingId)
    if (finding === undefined) throw notFound('NOT_FOUND')
    mustBeInUse(t, finding)
    if (finding.status === 'EnteredInError') throw conflict('FINDING_ENTERED_IN_ERROR')
    // What was replaced is history already: the line in its place is the one to mark.
    if (finding.status === 'Replaced') throw conflict('FINDING_NOT_CURRENT')
    markRow(t, finding.id)
    appendClinicalEntry(t, {
      patientId: finding.patient_id,
      entityType: 'ToothCondition',
      entityId: finding.id,
      action: 'EnteredInError',
      recordedBy: actingUserId,
      at: clock.now(),
      summary: `Marked ${describeFinding({ conditionType: finding.condition_type, toothCode: finding.tooth_code, surfaces: finding.surfaces })} as entered in error.`,
      beforeSummary: finding.status,
      afterSummary: 'EnteredInError',
      reason: input.reason ?? null,
      ids,
    })
    return { id: finding.id, status: 'EnteredInError' }
  })
}
