/**
 * Chart findings on a patient's teeth — one exam's worth at once, all or
 * nothing (AT03: "đối chiếu hạng mục, răng/vị trí và phim liên quan").
 *
 * | Rule | Code                                 | Field                  | Status |
 * |------|--------------------------------------|------------------------|--------|
 * | 15   | — append-only: this only ever inserts; see `mark-finding-entered-in-error` |
 * | 16   | `FINDING_SURFACES_INVALID`           | `findings.<i>.surfaces`| 422    |
 * | —    | `WHOLE_TOOTH_CONDITION_HAS_SURFACES` | `findings.<i>.surfaces`| 422    |
 * | —    | `DECAY_LEVEL_NOT_DECAY`              | `findings.<i>.decayLevel`| 422  |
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
 * Each finding gets its trail row (rule 127, `append-clinical-entry.ts`) in
 * the same `write()`, after every finding is in.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import { getConditionType, getTooth, insertFinding, patientOfPerson } from './clinical.repository.js'
import { DECAY } from './domain/conditions.js'
import { isCanonicalSurfaceSet, type ValidSurfaces } from './domain/surfaces.js'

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
  observedBy: string
  observedAt: string
}

export function recordFindings({ input, tx, clock, ids, actingUserId }: RecordFindingsDeps): RecordedFinding[] {
  return tx.write((t) => {
    const patient = patientOfPerson(t, input.personId)
    if (patient === undefined) throw notFound('NOT_FOUND')

    input.findings.forEach((finding, i) => {
      const tooth = getTooth(t, finding.toothCode)
      if (tooth === undefined) {
        throw unprocessable('REFERENCED_ROW_MISSING', undefined, `findings.${String(i)}.toothCode`)
      }
      const type = getConditionType(t, finding.conditionType)
      if (type === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `findings.${String(i)}.conditionType`)
      if (finding.decayLevel !== null && type.code !== DECAY) {
        throw unprocessable('DECAY_LEVEL_NOT_DECAY', undefined, `findings.${String(i)}.decayLevel`)
      }
      if (finding.surfaces === null) return
      if (!type.bySurface) {
        throw unprocessable('WHOLE_TOOTH_CONDITION_HAS_SURFACES', undefined, `findings.${String(i)}.surfaces`)
      }
      // Rule 16 — canonical, and on this tooth's own surfaces.
      if (!isCanonicalSurfaceSet(tooth.valid_surfaces as ValidSurfaces, finding.surfaces)) {
        throw unprocessable('FINDING_SURFACES_INVALID', undefined, `findings.${String(i)}.surfaces`)
      }
    })

    const observedAt = clock.now()
    const recorded = input.findings.map((finding) => {
      const id = ids.next()
      insertFinding(t, {
        id,
        patientId: patient.id,
        toothCode: finding.toothCode,
        surfaces: finding.surfaces,
        conditionType: finding.conditionType,
        status: finding.status,
        decayLevel: finding.decayLevel,
        grade: finding.grade,
        note: finding.note,
        observedBy: actingUserId,
        observedAt,
      })
      return {
        ...finding,
        id,
        patientId: patient.id,
        observedBy: actingUserId,
        observedAt,
      }
    })

    for (const finding of recorded) {
      appendClinicalEntry(t, {
        patientId: patient.id,
        entityType: 'ToothCondition',
        entityId: finding.id,
        action: 'Created',
        recordedBy: actingUserId,
        at: observedAt,
        summary: `Charted ${describeFinding(finding)}.`,
        afterSummary: finding.note,
        ids,
      })
    }
    return recorded
  })
}

/** "Caries on 37 (MO)" — the trail's plain-words name for a finding. */
export function describeFinding(finding: { conditionType: string; toothCode: string; surfaces: string | null }): string {
  const where = finding.surfaces === null ? finding.toothCode : `${finding.toothCode} (${finding.surfaces})`
  return `${finding.conditionType} on ${where}`
}
