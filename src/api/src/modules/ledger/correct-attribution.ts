/**
 * "Sửa người": the wrong person was written on an entry. The entry keeps what
 * it said; an `attribution_correction` row says who it really was, and the
 * newest one wins. Correcting twice adds a second row. Never an update.
 *
 * | Code                     | Field     | Status |
 * |--------------------------|-----------|--------|
 * | `NOT_FOUND`              | —         | 404    |
 * | `REFERENCED_ROW_MISSING` | `nowBy`   | 422    |
 * | `ATTRIBUTION_UNCHANGED`  | `nowBy`   | 422    |
 *
 * A clinical session is the one entry whose name money follows, so its
 * `performed_by` / `assistant_id` move too, and the commission still to be
 * earned goes to the right person. That is the deliberate exception to rule
 * 130, whose own route (`correct-session.ts`) still refuses to change a
 * performer silently: here the old name stays on record. Commission already
 * earned is not moved — the answer says so, and payroll has its adjustments.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { ownerOfClinicalRecord } from '../clinical/clinical-trail.repository.js'
import {
  entryPeople,
  insertCorrection,
  latestCorrection,
  personExists,
  sessionHasCommission,
  setSessionPerson,
  staffOfUser,
  type EntryKind,
} from './ledger.repository.js'

export interface CorrectAttributionDeps {
  input: { kind: EntryKind; entryId: string; nowBy: string; reason: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  correctedBy: string
}

export interface CorrectedAttribution {
  id: string
  wasBy: string | null
  nowBy: string
  /** The session already paid commission to the first name; it was left there. */
  commissionKept: boolean
}

export function correctAttribution({ input, tx, clock, ids, correctedBy }: CorrectAttributionDeps): CorrectedAttribution {
  return tx.write((t) => {
    const people = entryPeople(t, input.kind, input.entryId)
    if (people === undefined) throw notFound('NOT_FOUND')
    if (!personExists(t, input.nowBy)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'nowBy')
    const written = input.kind === 'SessionAssistant' ? people.helper_id : people.by_id
    const wasBy = latestCorrection(t, input.kind, input.entryId)?.now_by ?? written
    if (wasBy === input.nowBy) throw unprocessable('ATTRIBUTION_UNCHANGED', undefined, 'nowBy')

    let commissionKept = false
    if (input.kind === 'Session' || input.kind === 'SessionAssistant') {
      const staffId = staffOfUser(t, input.nowBy)
      if (staffId === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'nowBy')
      commissionKept = sessionHasCommission(t, input.entryId)
      const patientId = ownerOfClinicalRecord(t, 'ProcedureSession', input.entryId)
      if (!commissionKept && patientId !== undefined) {
        setSessionPerson(t, input.entryId, input.kind === 'Session' ? 'performed_by' : 'assistant_id', staffId)
        appendClinicalEntry(t, {
          patientId, entityType: 'ProcedureSession', entityId: input.entryId, action: 'Corrected', recordedBy: correctedBy, at: clock.now(),
          summary: input.kind === 'Session' ? 'Corrected who did the session.' : 'Corrected who assisted the session.',
          beforeSummary: wasBy, afterSummary: input.nowBy,
          // The trail wants a reason for every correction; the form does not.
          reason: input.reason ?? 'The wrong person was recorded.', ids,
        })
      }
    }

    const id = ids.next()
    insertCorrection(t, { id, kind: input.kind, entryId: input.entryId, wasBy, nowBy: input.nowBy, reason: input.reason, correctedBy, correctedAt: clock.now() })
    return { id, wasBy, nowBy: input.nowBy, commissionKept }
  })
}
