/**
 * Complete a session: the doctor confirms the work actually done (AT03's
 * handover point: "Bác sĩ kiểm tra và xác nhận nội dung chuyên môn cùng hạng
 * mục thực tế đã làm").
 *
 * | Rule | Code                     | Field | Status |
 * |------|--------------------------|-------|--------|
 * | 20   | `SESSION_NEEDS_ACCEPTED` | —     | 422    |
 * | —    | `SESSION_NOT_OPEN`       | —     | 409    |
 *
 * Rule 20 is re-checked: a procedure skipped after its session opened has no
 * agreed work left to complete. `completed_at` is the server's clock
 * (`ck_session_completed_has_time` travels with `Completed`).
 *
 * The procedure follows in the same `write()`: to `InProgress` if it was not
 * yet, and to `Completed` when this session brings the completed count to
 * `planned_sessions` — each step a decision on the trail, rules 7–10 kept by
 * planning's `advanceProcedure`. `billable_amount` stays NULL: the price binds
 * when the session is invoiced (slice S6).
 *
 * A session with no visit yet picks up the patient's open visit, the same way
 * `start-session` does.
 *
 * This is also where a dictated note is transcribed (slice S13): whoever
 * types it is the principal, `dictatedBy` names the clinician who spoke it,
 * and the trail row (rule 127) records both. `performed_by` is untouched —
 * the typist never becomes the performer (rule 130).
 *
 * The session that finishes the item also updates the tooth chart, and the doctor
 * says there which findings are over (`chart-finished-work.ts`).
 *
 * Commission (slice S19): if an issued invoice already binds the session's
 * value, the doctor and assistant earn in this same write
 * (`commission/earn-session-commission.ts`); otherwise they earn when it is issued.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { earnSessionCommission } from '../commission/earn-session-commission.js'
import { advanceProcedure } from '../planning/advance-procedure.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import { chartFinishedWork } from './chart-finished-work.js'
import {
  completeSessionRow,
  completedSessionCount,
  getSession,
  openVisitOf,
  procedureContext,
  staffNameOf,
} from './clinical.repository.js'
import { finishesProcedure, isAtLeastAccepted, stepsToward } from './domain/session-progress.js'

export interface CompleteSessionInput {
  sessionId: string
  progressNote: string | null
  /** Replaces the next step noted when the session opened; null keeps it. */
  nextStepNote: string | null
  /** `staff_profile.id` of the clinician who dictated the note, when someone else types it. */
  dictatedBy: string | null
  /** Read when this finishes the procedure: the findings it was for that the doctor says are over. Undefined: nobody was asked. */
  treated?: readonly string[] | undefined
}

export interface CompleteSessionDeps {
  input: CompleteSessionInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export interface CompletedSession {
  id: string
  procedureId: string
  sessionNumber: number
  status: 'Completed'
  completedAt: string
  visitId: string | null
  completedSessions: number
  plannedSessions: number
  procedureStatus: string
}

export function completeSession({ input, tx, clock, ids, actingUserId }: CompleteSessionDeps): CompletedSession {
  return tx.write((t) => completeSessionWithin(t, { input, at: clock.now(), ids, actingUserId }))
}

/** The same, inside the caller's write (`record-session.ts`). */
export function completeSessionWithin(t: Tx, { input, at, ids, actingUserId }: { input: CompleteSessionInput; at: Instant; ids: Ids; actingUserId: string }): CompletedSession {
  const session = getSession(t, input.sessionId)
  if (session === undefined) throw notFound('NOT_FOUND')
  if (session.status !== 'Scheduled') throw conflict('SESSION_NOT_OPEN')

  const procedure = procedureContext(t, session.procedure_id)
  if (procedure === undefined) throw notFound('NOT_FOUND')
  // Rule 20 — still agreed work.
  if (!isAtLeastAccepted(procedure.status)) throw unprocessable('SESSION_NEEDS_ACCEPTED')
  const dictatedByName = input.dictatedBy === null ? null : staffNameOf(t, input.dictatedBy)
  if (dictatedByName === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'dictatedBy')

  const visitId = session.visit_id ?? openVisitOf(t, procedure.person_id)?.id ?? null
  completeSessionRow(t, session.id, {
    completedAt: at,
    progressNote: input.progressNote,
    nextStepNote: input.nextStepNote,
    visitId,
  })

  const completedSessions = completedSessionCount(t, procedure.id)
  const target = finishesProcedure(completedSessions, procedure.planned_sessions) ? 'Completed' : 'InProgress'
  const procedureStatus = advanceProcedure(t, {
    procedureId: procedure.id,
    currentStatus: procedure.status,
    steps: stepsToward(procedure.status, target),
    at,
    by: actingUserId,
    ids,
    note: `Session ${String(session.session_number)} of ${String(procedure.planned_sessions)} completed.`,
  })

  const dictation = dictatedByName === null ? '' : ` Note transcribed from ${dictatedByName}'s dictation.`
  appendClinicalEntry(t, {
    patientId: procedure.patient_id,
    entityType: 'ProcedureSession',
    entityId: session.id,
    action: 'Updated',
    recordedBy: actingUserId,
    at,
    summary: `Completed session ${String(session.session_number)}.${dictation}`,
    afterSummary: input.progressNote,
    ids,
  })
  if (target === 'Completed' && procedure.status !== 'Completed') {
    chartFinishedWork(t, { procedureId: procedure.id, patientId: procedure.patient_id, at, ids, actingUserId, said: input.treated })
  }
  earnSessionCommission(t, { sessionId: session.id, at, ids })

  return {
    id: session.id,
    procedureId: procedure.id,
    sessionNumber: session.session_number,
    status: 'Completed',
    completedAt: at,
    visitId,
    completedSessions,
    plannedSessions: procedure.planned_sessions,
    procedureStatus,
  }
}
