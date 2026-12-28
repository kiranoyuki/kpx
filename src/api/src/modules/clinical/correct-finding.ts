/**
 * Correct a finding that was written down wrong: the tooth, the condition, its
 * surfaces, or what was said of it. Rule 15 holds, so the entry itself is never
 * rewritten: a new row takes its place and the old one stays, marked Replaced.
 *
 * | Code                       | Field           | When                                                 | Status |
 * |----------------------------|-----------------|------------------------------------------------------|--------|
 * | `FINDING_NOT_CURRENT`      | —               | it was treated, marked as a mistake or replaced since | 409    |
 * | `FINDING_ALREADY_ON_TOOTH` | `conditionType` | that tooth has an open line for the condition         | 409    |
 * | `FINDING_UNCHANGED`        | —               | nothing differs                                      | 422    |
 * | `RECORD_NOT_IN_USE`        | —               | it is on a record that a later one took over from    | 409    |
 *
 * The entry itself is checked as a new one is (`checkFinding`). The two rows and
 * their trail (rule 127) are one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import { getFinding, openFindingOf } from './clinical.repository.js'
import { isCurrentFinding } from './domain/conditions.js'
import { checkFinding, describeFinding, isSame, takePlaceOf, type FindingInput, type RecordedFinding } from './record-findings.js'
import { mustBeInUse } from './record-in-use.js'

export interface CorrectFindingDeps {
  input: FindingInput & { findingId: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever says it was wrong — the new entry's `observed_by`. */
  actingUserId: string
}

export function correctFinding({ input: { findingId, ...now }, tx, clock, ids, actingUserId }: CorrectFindingDeps): RecordedFinding {
  return tx.write((t) => {
    const was = getFinding(t, findingId)
    if (was === undefined) throw notFound('NOT_FOUND')
    mustBeInUse(t, was)
    if (!isCurrentFinding(was.status)) throw conflict('FINDING_NOT_CURRENT')
    checkFinding(t, now)
    if (openFindingOf(t, was.clinical_record_id, now.toothCode, now.conditionType, was.id) !== undefined) {
      throw conflict('FINDING_ALREADY_ON_TOOTH', undefined, 'conditionType')
    }
    if (was.tooth_code === now.toothCode && was.condition_type === now.conditionType && isSame(was, now)) throw unprocessable('FINDING_UNCHANGED')

    const at = clock.now()
    const finding = { ...now, id: ids.next(), patientId: was.patient_id, clinicalRecordId: was.clinical_record_id, observedBy: actingUserId, observedAt: at }
    takePlaceOf(t, was, finding)

    const before = describeFinding({ conditionType: was.condition_type, toothCode: was.tooth_code, surfaces: was.surfaces })
    const after = describeFinding(finding)
    const entry = { patientId: was.patient_id, entityType: 'ToothCondition' as const, recordedBy: actingUserId, at, ids }
    appendClinicalEntry(t, { ...entry, entityId: was.id, action: 'Updated', summary: `Replaced ${before}: corrected.`, beforeSummary: was.status, afterSummary: 'Replaced' })
    appendClinicalEntry(t, { ...entry, entityId: finding.id, action: 'Corrected', summary: `Corrected ${before} to ${after}.`, beforeSummary: was.note, afterSummary: finding.note, reason: `Was ${before}.` })
    return finding
  })
}
