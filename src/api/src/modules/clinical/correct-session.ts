/**
 * Correct a completed session's record: the doctor reads back what was typed
 * and a word is wrong (`decisions.md` 2026-12-05, ruling 2: "a receptionist
 * may log or update clinical data, with a trail").
 *
 * | Rule | Code                               | Field         | Status |
 * |------|------------------------------------|---------------|--------|
 * | 130  | `CLINICAL_PERFORMER_IMMUTABLE`     | `performedBy` | 422    |
 * | —    | `SESSION_NOT_COMPLETED`            | —             | 409    |
 * | —    | `CLINICAL_CORRECTION_NEEDS_REASON` | `reason`      | 422    |
 * | —    | `CLINICAL_CORRECTION_EMPTY`        | —             | 422    |
 *
 * The notes are corrected; the treating clinician is not. A correction that
 * names a different `performedBy` is refused (rule 130): who did the work is
 * a clinical fact, and the person typing a correction never changes it. The
 * same clinician, sent back unchanged, is no change at all.
 *
 * The note update and its `Corrected` trail row — what it said, what it says
 * now, why — share one `write()`. An open session is completed, not
 * corrected.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import { correctSessionNotes, getSession, procedureContext } from './clinical.repository.js'

export interface CorrectSessionInput {
  sessionId: string
  /** The corrected text; null keeps what is there. */
  progressNote: string | null
  nextStepNote: string | null
  /** Sent only to assert the performer; any other value is refused. */
  performedBy: string | null
  reason: string | null
}

export interface CorrectSessionDeps {
  input: CorrectSessionInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export interface CorrectedSession {
  id: string
  progressNote: string | null
  nextStepNote: string | null
  entryId: string
}

export function correctSession({ input, tx, clock, ids, actingUserId }: CorrectSessionDeps): CorrectedSession {
  return tx.write((t) => {
    const session = getSession(t, input.sessionId)
    if (session === undefined) throw notFound('NOT_FOUND')
    if (session.status !== 'Completed') throw conflict('SESSION_NOT_COMPLETED')

    // Rule 130 — the typist is not the performer.
    if (input.performedBy !== null && input.performedBy !== session.performed_by) {
      throw unprocessable('CLINICAL_PERFORMER_IMMUTABLE', undefined, 'performedBy')
    }
    const reason = input.reason?.trim() ?? ''
    if (reason === '') throw unprocessable('CLINICAL_CORRECTION_NEEDS_REASON', undefined, 'reason')

    const before = { progressNote: session.progress_note, nextStepNote: session.next_step_note }
    const after = {
      progressNote: input.progressNote ?? before.progressNote,
      nextStepNote: input.nextStepNote ?? before.nextStepNote,
    }
    const changed = (Object.keys(before) as Array<keyof typeof before>).filter((k) => before[k] !== after[k])
    if (changed.length === 0) throw unprocessable('CLINICAL_CORRECTION_EMPTY')

    const procedure = procedureContext(t, session.procedure_id)
    if (procedure === undefined) throw notFound('NOT_FOUND')

    correctSessionNotes(t, session.id, after)
    const entryId = appendClinicalEntry(t, {
      patientId: procedure.patient_id,
      entityType: 'ProcedureSession',
      entityId: session.id,
      action: 'Corrected',
      recordedBy: actingUserId,
      at: clock.now(),
      summary: `Corrected the session ${String(session.session_number)} ${changed.map((k) => LABEL[k]).join(' and ')}.`,
      beforeSummary: describe(before, changed),
      afterSummary: describe(after, changed),
      reason,
      ids,
    })

    return { id: session.id, ...after, entryId }
  })
}

const LABEL = { progressNote: 'progress note', nextStepNote: 'next step' } as const

/** Only what changed, so the trail reads as the edit rather than the whole record. */
function describe(notes: Record<keyof typeof LABEL, string | null>, changed: Array<keyof typeof LABEL>): string {
  if (changed.length === 1) return notes[changed[0] as keyof typeof LABEL] ?? '—'
  return changed.map((k) => `${LABEL[k]}: ${notes[k] ?? '—'}`).join(' · ')
}
