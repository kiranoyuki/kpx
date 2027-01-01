/**
 * The chart follows the work: when an item's **final** session is completed,
 * each of its teeth gets what the service leaves behind (a filling, a crown,
 * no tooth) and the findings it treated are marked Resolved
 * (`entities.md`, ToothCondition; `domain/finished-work.ts` says which).
 *
 * Which findings are over is the doctor's to say (`said`): a temporary filling or a
 * film is finished, and the caries it was for is not. One that the item was not for
 * is refused. When nobody was asked, it is those the item was for, except the ones
 * another item still has to be done for.
 *
 * | Code                     | Field     | Status |
 * |--------------------------|-----------|--------|
 * | `REFERENCED_ROW_MISSING` | `treated` | 422    |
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

import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import {
  currentFindingsOn,
  findingOnRecord,
  findingsStillNeedingWork,
  getConditionType,
  insertFinding,
  resolveFinding,
  resultOf,
  surfacesOn,
  teethOfProcedure,
} from './clinical.repository.js'
import { leftOn, treatedBy, type CurrentFinding } from './domain/finished-work.js'
import { describeFinding } from './record-findings.js'
import { recordInUseOrFirst } from './record-in-use.js'

export function chartFinishedWork(t: Tx, { procedureId, patientId, at, ids, actingUserId, said }: {
  procedureId: string
  patientId: string
  at: Instant
  ids: Ids
  actingUserId: string
  said: readonly string[] | undefined
}): void {
  const leaves = resultOf(t, procedureId)
  // There is one: the plan this item is in was made in one.
  const recordId = recordInUseOrFirst(t, { patientId, actingUserId, at, ids })
  const log = (entityId: string, action: 'Created' | 'Updated', summary: string, change: { before?: string; after: string }) =>
    appendClinicalEntry(t, {
      patientId, entityType: 'ToothCondition', entityId, action, recordedBy: actingUserId, at, summary,
      beforeSummary: change.before ?? null, afterSummary: change.after, ids,
    })

  const links = teethOfProcedure(t, procedureId).map((link) => ({ ...link, for: link.condition_ids.map((id) => findingOnRecord(t, recordId, id)) }))
  const all = links.flatMap((link) => link.for)
  if (said?.some((id) => !all.includes(id)) === true) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'treated')
  const needed = findingsStillNeedingWork(t, patientId).map((id) => findingOnRecord(t, recordId, id))
  const over = new Set(said ?? all.filter((id) => !needed.includes(id)))
  const staying = new Set([...all, ...needed].filter((id) => !over.has(id)))

  for (const link of links) {
    const left = leftOn(leaves, link.role)
    const result = left === null ? null : (getConditionType(t, left) ?? null)
    const current: CurrentFinding[] = currentFindingsOn(t, recordId, link.tooth_code).map((f) => ({
      id: f.id, toothCode: f.tooth_code, surfaces: f.surfaces, conditionType: f.condition_type, layer: f.layer, status: f.status,
    }))
    const treated = treatedBy({ result, over, staying, current })
    for (const finding of treated) {
      resolveFinding(t, finding.id, at)
      log(finding.id, 'Updated', `Resolved ${describeFinding(finding)}: treated.`, { before: finding.status, after: 'Resolved' })
    }

    if (result === null) continue
    const surfaces = result.bySurface ? (link.surfaces ?? surfacesOn(t, link.tooth_code, current.filter((f) => link.for.includes(f.id)).map((f) => f.surfaces))) : null
    if (current.some((f) => f.conditionType === result.code && f.surfaces === surfaces && !treated.includes(f))) continue
    const id = ids.next()
    insertFinding(t, {
      id, patientId, clinicalRecordId: recordId, toothCode: link.tooth_code, surfaces, conditionType: result.code, status: 'Active', decayLevel: null, grade: null, note: null,
      observedBy: actingUserId, observedAt: at, observedDuringProcedureId: procedureId,
    })
    log(id, 'Created', `Charted ${describeFinding({ conditionType: result.code, toothCode: link.tooth_code, surfaces })}: work finished.`, { after: result.code })
  }
}
