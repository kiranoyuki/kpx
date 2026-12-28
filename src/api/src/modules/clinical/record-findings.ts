/**
 * Chart findings on a patient's teeth — one exam's worth at once, all or
 * nothing (AT03: "đối chiếu hạng mục, răng/vị trí và phim liên quan").
 *
 * | Rule | Code                                 | Field                  | Status |
 * |------|--------------------------------------|------------------------|--------|
 * | 15   | — append-only: what was recorded is never rewritten, see below |
 * | 16   | `FINDING_SURFACES_INVALID`           | `findings.<i>.surfaces`| 422    |
 * | —    | `WHOLE_TOOTH_CONDITION_HAS_SURFACES` | `findings.<i>.surfaces`| 422    |
 * | —    | `DECAY_LEVEL_NOT_DECAY`              | `findings.<i>.decayLevel`| 422  |
 * | —    | `RECORD_NOT_IN_USE`                  | `recordId`             | 409    |
 *
 * They go on the patient's clinical record in use (`record-in-use.ts`); the
 * first findings of a patient open their first one.
 *
 * Rule 16 is the ported `trg_cond_surfaces_valid`: surfaces must be a
 * canonical subset of that tooth's own valid surfaces (`domain/surfaces.ts`,
 * proved equal to `surface_combination`). Which conditions exist, and which
 * take surfaces, is `condition_type`'s to say; no CHECK repeats it.
 *
 * Every finding is validated before any is written, and the inserts share one
 * `write()`: an exam is never half-charted. `observed_at` is the server's
 * clock and `observed_by` the acting user (`conventions.md` §4).
 *
 * A condition still open on a tooth is one line, however many times it is found:
 * its surfaces add up, and what is said again takes the place of what was said
 * before. That is a new row; the old one stays as it was, marked Replaced
 * (`takePlaceOf`). Nothing new to say writes nothing.
 *
 * Each finding gets its trail row (rule 127, `append-clinical-entry.ts`) in
 * the same `write()`, after every finding is in.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import {
  getConditionType,
  getTooth,
  insertFinding,
  openFindingOf,
  patientOfPerson,
  replaceFinding,
  type FindingHeadRow,
  type NewFinding,
} from './clinical.repository.js'
import { DECAY } from './domain/conditions.js'
import { isCanonicalSurfaceSet, type ValidSurfaces } from './domain/surfaces.js'
import { recordInUse, recordInUseOrFirst } from './record-in-use.js'

export interface FindingInput {
  toothCode: string
  /** Canonical-ordered surfaces, or null for a whole-tooth finding. */
  surfaces: string | null
  /** `condition_type.code`. */
  conditionType: string
  status: 'Active' | 'Monitoring'
  /** S1 to S4, on decay only. */
  decayLevel: number | null
  /** The clinic's Phân loại, 0 to 4. */
  grade: number | null
  note: string | null
}

export interface RecordFindingsInput {
  personId: string
  /** The clinical record they were found for: refused if a later one has been opened since. */
  recordId?: string | null
  findings: readonly FindingInput[]
}

export interface RecordFindingsDeps {
  input: RecordFindingsInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of the staff member charting — `observed_by`. */
  actingUserId: string
}

export interface RecordedFinding extends FindingInput {
  id: string
  patientId: string
  clinicalRecordId: string
  observedBy: string
  observedAt: string
}

export function recordFindings({ input, tx, clock, ids, actingUserId }: RecordFindingsDeps): RecordedFinding[] {
  return tx.write((t) => {
    const patient = patientOfPerson(t, input.personId)
    if (patient === undefined) throw notFound('NOT_FOUND')
    if (input.recordId != null && input.recordId !== recordInUse(t, patient.id)) throw conflict('RECORD_NOT_IN_USE', undefined, 'recordId')

    const at = clock.now()
    const recordId = recordInUseOrFirst(t, { patientId: patient.id, actingUserId, at, ids })
    return recordWithin(t, { patientId: patient.id, recordId, findings: input.findings, at, ids, actingUserId })
  })
}

/** One exam, inside the caller's write. */
export function recordWithin(t: Tx, { patientId, recordId, findings, at, ids, actingUserId }: {
  patientId: string
  recordId: string
  findings: readonly FindingInput[]
  at: Instant
  ids: Ids
  actingUserId: string
}): RecordedFinding[] {
  const valid = findings.map((finding, i) => checkFinding(t, finding, `findings.${String(i)}.`))
  const on = { patientId, clinicalRecordId: recordId }

  const recorded: RecordedFinding[] = []
  const written: Array<{ finding: RecordedFinding; was: FindingHeadRow | undefined }> = []
  findings.forEach((said, i) => {
    const was = openFindingOf(t, recordId, said.toothCode, said.conditionType)
    const now = was === undefined ? said : together(was, said, valid[i] ?? '')
    if (was !== undefined && isSame(was, now)) {
      recorded.push({ ...now, ...on, id: was.id, observedBy: was.observed_by, observedAt: was.observed_at })
      return
    }
    const finding = { ...now, ...on, id: ids.next(), observedBy: actingUserId, observedAt: at }
    if (was === undefined) insertFinding(t, finding)
    else takePlaceOf(t, was, finding)
    recorded.push(finding)
    written.push({ finding, was })
  })

  const log = (entityId: string, action: 'Created' | 'Updated', summary: string, change: { before?: string | null; after: string | null }) =>
    appendClinicalEntry(t, {
      patientId, entityType: 'ToothCondition', entityId, action, recordedBy: actingUserId, at, summary,
      beforeSummary: change.before ?? null, afterSummary: change.after, ids,
    })
  for (const { finding, was } of written) {
    if (was !== undefined) {
      log(was.id, 'Updated', `Replaced ${describeFinding({ ...finding, surfaces: was.surfaces })}: found again.`, { before: was.status, after: 'Replaced' })
    }
    log(finding.id, 'Created', `Charted ${describeFinding(finding)}.`, { before: was?.note ?? null, after: finding.note })
  }
  return recorded
}

/** A finding as typed: the tooth, the condition and what may be said of it. Answers with the tooth's surfaces; `at` leads to its fields. */
export function checkFinding(t: Tx, finding: FindingInput, at = ''): ValidSurfaces {
  const tooth = getTooth(t, finding.toothCode)
  if (tooth === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `${at}toothCode`)
  const type = getConditionType(t, finding.conditionType)
  if (type === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `${at}conditionType`)
  if (finding.decayLevel !== null && type.code !== DECAY) throw unprocessable('DECAY_LEVEL_NOT_DECAY', undefined, `${at}decayLevel`)

  const surfaces = tooth.valid_surfaces as ValidSurfaces
  if (finding.surfaces === null) return surfaces
  if (!type.bySurface) throw unprocessable('WHOLE_TOOTH_CONDITION_HAS_SURFACES', undefined, `${at}surfaces`)
  // Rule 16 — canonical, and on this tooth's own surfaces.
  if (!isCanonicalSurfaceSet(surfaces, finding.surfaces)) throw unprocessable('FINDING_SURFACES_INVALID', undefined, `${at}surfaces`)
  return surfaces
}

/**
 * A new line in the place of an old one, which stays as it was, marked Replaced.
 * An item planned for the old line follows while it is still the same condition
 * on the same surfaces of the same tooth. Otherwise it keeps pointing at the old
 * one until somebody says the work still suits (`confirm-procedure-tooth.ts`).
 */
export function takePlaceOf(t: Tx, was: FindingHeadRow, finding: NewFinding): void {
  const sameCondition = was.condition_type === finding.conditionType
  insertFinding(t, { ...finding, replacesId: was.id, severity: sameCondition && finding.grade === null ? was.severity : null })
  replaceFinding(t, was.id, finding.id, sameCondition && was.tooth_code === finding.toothCode && was.surfaces === finding.surfaces)
}

/** What is on record with what is found now: surfaces add up, and the rest is as last said. */
function together(was: FindingHeadRow, now: FindingInput, valid: string): FindingInput {
  const surfaces = [...valid].filter((s) => was.surfaces?.includes(s) === true || now.surfaces?.includes(s) === true).join('')
  return {
    ...now, surfaces: surfaces === '' ? null : surfaces,
    decayLevel: now.decayLevel ?? was.decay_level, grade: now.grade ?? was.grade, note: now.note ?? was.note,
  }
}

export const isSame = (was: FindingHeadRow, now: FindingInput): boolean =>
  was.surfaces === now.surfaces && was.status === now.status && was.decay_level === now.decayLevel && was.grade === now.grade && was.note === now.note

/** "Caries on 37 (MO)" — the trail's plain-words name for a finding. */
export function describeFinding(finding: { conditionType: string; toothCode: string; surfaces: string | null }): string {
  const where = finding.surfaces === null ? finding.toothCode : `${finding.toothCode} (${finding.surfaces})`
  return `${finding.conditionType} on ${where}`
}
