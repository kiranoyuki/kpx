/**
 * Start a session at the chair: the visit's work on an agreed procedure
 * begins (AT03: "Hỗ trợ bác sĩ và ghi nhận tại ghế").
 *
 * | Rule | Code                     | Field         | Status |
 * |------|--------------------------|---------------|--------|
 * | 20   | `SESSION_NEEDS_ACCEPTED` | `procedureId` | 422    |
 * | —    | `SESSION_ALREADY_OPEN`   | `procedureId` | 409    |
 *
 * Rule 20 is the ported `trg_session_needs_accepted`: work cannot happen on a
 * procedure the patient has not agreed to. One open session per procedure —
 * a session booked ahead (the seed's `ps-05`) is completed, not started again.
 *
 * The session is numbered after the last one and carries the patient's open
 * visit, when there is one (`procedure_session.visit_id`, from `1201`): a
 * walk-in has no appointment, so the visit is how the desk later finds what
 * was done at this attendance.
 *
 * The procedure moves to `InProgress` in the same `write()`, one legal step at
 * a time (`Accepted → Scheduled → InProgress`), each step its own decision on
 * the trail — planning's `advanceProcedure` keeps rules 7–10. The session is
 * written first, so the rollback test can make a decision insert fail. Its
 * clinical trail row (rule 127) is written last, naming who opened it and
 * who treats: the two are different people when the desk records it.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { advanceProcedure } from '../planning/advance-procedure.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import {
  insertSession,
  nextSessionNumber,
  openSessionOf,
  openVisitOf,
  procedureContext,
  staffNameOf,
} from './clinical.repository.js'
import { isAtLeastAccepted, stepsToward } from './domain/session-progress.js'

export interface StartSessionInput {
  procedureId: string
  /** `staff_profile.id` of the doctor doing the work. */
  performedBy: string
  assistantId: string | null
  nextStepNote: string | null
}

export interface StartSessionDeps {
  input: StartSessionInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever records it — the decisions' `decided_by`. */
  actingUserId: string
}

export interface StartedSession {
  id: string
  procedureId: string
  sessionNumber: number
  status: 'Scheduled'
  performedBy: string
  assistantId: string | null
  visitId: string | null
  startedAt: string
  procedureStatus: string
}

export function startSession({ input, tx, clock, ids, actingUserId }: StartSessionDeps): StartedSession {
  return tx.write((t) => {
    const procedure = procedureContext(t, input.procedureId)
    if (procedure === undefined) throw notFound('NOT_FOUND')

    // Rule 20 — only on a procedure the patient has agreed to.
    if (!isAtLeastAccepted(procedure.status)) {
      throw unprocessable('SESSION_NEEDS_ACCEPTED', undefined, 'procedureId')
    }
    if (openSessionOf(t, procedure.id) !== undefined) {
      throw conflict('SESSION_ALREADY_OPEN', undefined, 'procedureId')
    }
    const performer = staffNameOf(t, input.performedBy)
    if (performer === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'performedBy')
    }
    if (input.assistantId !== null && staffNameOf(t, input.assistantId) === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'assistantId')
    }

    const at = clock.now()
    const visitId = openVisitOf(t, procedure.person_id)?.id ?? null
    const id = ids.next()
    const sessionNumber = nextSessionNumber(t, procedure.id)
    insertSession(t, {
      id,
      procedureId: procedure.id,
      sessionNumber,
      performedBy: input.performedBy,
      assistantId: input.assistantId,
      visitId,
      nextStepNote: input.nextStepNote,
    })

    const procedureStatus = advanceProcedure(t, {
      procedureId: procedure.id,
      currentStatus: procedure.status,
      steps: stepsToward(procedure.status, 'InProgress'),
      at,
      by: actingUserId,
      ids,
      note: `Session ${String(sessionNumber)} started at the chair.`,
    })

    appendClinicalEntry(t, {
      patientId: procedure.patient_id,
      entityType: 'ProcedureSession',
      entityId: id,
      action: 'Created',
      recordedBy: actingUserId,
      at,
      summary: `Opened session ${String(sessionNumber)}; treating clinician ${performer}.`,
      afterSummary: input.nextStepNote,
      ids,
    })

    return {
      id,
      procedureId: procedure.id,
      sessionNumber,
      status: 'Scheduled',
      performedBy: input.performedBy,
      assistantId: input.assistantId,
      visitId,
      startedAt: at,
      procedureStatus,
    }
  })
}
