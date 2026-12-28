/**
 * The chart follows the work: when an item's **final** session is completed,
 * each of its teeth gets what the service leaves behind (a filling, a crown,
 * no tooth) and the findings it treated are marked Resolved
 * (`entities.md`, ToothCondition; `domain/finished-work.ts` says which).
 *
 * It is drawn on the clinical record in use, whichever record the plan was made in:
 * that is where the mouth is looked at now. An item planned for a finding on an
 * older record, which is only read, treats the same condition of that tooth on
 * this one, if it was found again (`onRecord`).
 *
 * Rule 15 still holds: nothing is removed. A treated finding keeps its row and
 * gains the time it was resolved; the result is a new row. A result somebody
 * already charted by hand is not charted twice.
 *
 * Takes a `Tx`: it is part of the write that completes the session, with a
 * trail row for every change (rule 127).
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import {
  currentFindingsOn,
  findingsStillNeedingWork,
  getConditionType,
  insertFinding,
  latestVersionOf,
  openFindingOf,
  resolveFinding,
  serviceOutcomeOf,
  teethOfProcedure,
} from './clinical.repository.js'
import { leftOn, treatedBy, type CurrentFinding } from './domain/finished-work.js'
import { describeFinding } from './record-findings.js'
import { recordInUseOrFirst } from './record-in-use.js'

export function chartFinishedWork(t: Tx, { procedureId, patientId, at, ids, actingUserId }: {
  procedureId: string
  patientId: string
  at: Instant
  ids: Ids
  actingUserId: string
}): void {
  const { leaves, usualWork } = serviceOutcomeOf(t, procedureId)
  // There is one: the plan this item is in was made in one.
  const recordId = recordInUseOrFirst(t, { patientId, actingUserId, at, ids })
  const stillNeeded = new Set(findingsStillNeedingWork(t, patientId).map((id) => onRecord(t, recordId, id)))
  const log = (entityId: string, action: 'Created' | 'Updated', summary: string, change: { before?: string; after: string }) =>
    appendClinicalEntry(t, {
      patientId, entityType: 'ToothCondition', entityId, action, recordedBy: actingUserId, at, summary,
      beforeSummary: change.before ?? null, afterSummary: change.after, ids,
    })

  for (const link of teethOfProcedure(t, procedureId)) {
    const left = leftOn(leaves, link.role)
    const result = left === null ? null : (getConditionType(t, left) ?? null)
    const current: CurrentFinding[] = currentFindingsOn(t, recordId, link.tooth_code).map((f) => ({
      id: f.id, toothCode: f.tooth_code, surfaces: f.surfaces, conditionType: f.condition_type, layer: f.layer, status: f.status, usualWork: f.usual_work,
    }))
    const addressesConditionId = link.addresses_condition_id === null ? null : onRecord(t, recordId, link.addresses_condition_id)
    const treated = treatedBy({ result, usualWork, addressesConditionId, current, stillNeeded })
    for (const finding of treated) {
      resolveFinding(t, finding.id, at)
      log(finding.id, 'Updated', `Resolved ${describeFinding(finding)}: treated.`, { before: finding.status, after: 'Resolved' })
    }

    if (result === null) continue
    const named = current.find((f) => f.id === addressesConditionId)
    const surfaces = result.bySurface ? (link.surfaces ?? named?.surfaces ?? null) : null
    if (current.some((f) => f.conditionType === result.code && f.surfaces === surfaces && !treated.includes(f))) continue
    const id = ids.next()
    insertFinding(t, {
      id, patientId, clinicalRecordId: recordId, toothCode: link.tooth_code, surfaces, conditionType: result.code, status: 'Active', decayLevel: null, grade: null, note: null,
      observedBy: actingUserId, observedAt: at, observedDuringProcedureId: procedureId,
    })
    log(id, 'Created', `Charted ${describeFinding({ conditionType: result.code, toothCode: link.tooth_code, surfaces })}: work finished.`, { after: result.code })
  }
}

/** The finding work was planned for or, when that is on an older record, the same condition of its tooth on this one. */
function onRecord(t: Tx, recordId: string, findingId: string): string {
  const planned = latestVersionOf(t, findingId)
  if (planned === undefined || planned.clinical_record_id === recordId) return findingId
  return openFindingOf(t, recordId, planned.tooth_code, planned.condition_type)?.id ?? findingId
}
