/**
 * "Ghi buổi": write down one finished session, in one entry. Whatever is
 * missing on the way is filled in inside the same `write()`: a session nobody
 * opened is opened, then completed, with every rule of the two commands it is
 * made of (`start-session.ts`, `complete-session.ts`).
 *
 * The names given here win over the ones written when the session was opened:
 * they are typed after the work, by someone who knows who did it. Leaving them
 * out keeps what is there, or the plan's doctor. An assistant of null means that
 * nobody helped, also when the session was opened with a name.
 *
 * The screen can say how many sessions were done when it was read. If that is
 * another number by now, the same work was saved on another screen, or by this
 * one with its answer lost, and it is not written down twice.
 *
 * When it finishes the service, `treated` says which of the findings it was for
 * are over (`chart-finished-work.ts`).
 *
 * | Code                       | Field          | Status |
 * |----------------------------|----------------|--------|
 * | `SESSION_ALREADY_RECORDED` | `sessionsDone` | 409    |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { completedSessionCount, openSessionOf, procedureContext, setSessionStaff, staffNameOf } from './clinical.repository.js'
import { completeSessionWithin, type CompletedSession } from './complete-session.js'
import { startSessionWithin } from './start-session.js'

export interface RecordSessionDeps {
  input: { procedureId: string; performedBy: string | null; assistantId: string | null | undefined; progressNote: string | null; nextStepNote: string | null; clinicalJustification?: string | null; sessionsDone?: number | undefined; treated?: readonly string[] | undefined }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
  /** The login typing it in. Defaults to `actingUserId`. */
  recordedBy?: string
}

export function recordSession({ input, tx, clock, ids, actingUserId, recordedBy = actingUserId }: RecordSessionDeps): CompletedSession {
  return tx.write((t) => {
    if (procedureContext(t, input.procedureId) === undefined) throw notFound('NOT_FOUND')
    if (input.sessionsDone !== undefined && input.sessionsDone !== completedSessionCount(t, input.procedureId)) throw conflict('SESSION_ALREADY_RECORDED', undefined, 'sessionsDone')
    const at = clock.now()
    const open = openSessionOf(t, input.procedureId)
    if (open !== undefined) {
      for (const field of ['performedBy', 'assistantId'] as const) {
        const staffId = input[field]
        if (staffId != null && staffNameOf(t, staffId) === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)
      }
      setSessionStaff(t, open.id, { performedBy: input.performedBy, assistantId: input.assistantId })
    }
    const sessionId = open?.id ?? startSessionWithin(t, {
      input: { procedureId: input.procedureId, performedBy: input.performedBy, assistantId: input.assistantId ?? null, nextStepNote: null, clinicalJustification: input.clinicalJustification ?? null },
      at, ids, actingUserId, recordedBy,
    }).id
    return completeSessionWithin(t, {
      input: { sessionId, progressNote: input.progressNote, nextStepNote: input.nextStepNote, dictatedBy: null, treated: input.treated },
      at, ids, actingUserId,
    })
  })
}
