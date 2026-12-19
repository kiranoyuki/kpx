/**
 * Record what the patient decided at the chair (slice S9): keep the plan, add
 * work now, do it another day, or still considering. One row per decision;
 * a change of mind is a new row, never an edit.
 *
 * | Rule | Code                             | Field            | Status |
 * |------|----------------------------------|------------------|--------|
 * | —    | `REQUIRED_FIELD_MISSING`         | what the choice must carry (`domain/chair-choice.ts`) | 422 |
 * | —    | `CHOICE_FIELD_NOT_ALLOWED`       | what it must not  | 422    |
 * | 105  | `CHOICE_PROCEDURE_OTHER_PATIENT` | `procedureId`    | 422    |
 * | 106  | `CHOICE_TASK_OTHER_PATIENT`      | `followUpTaskId` | 422    |
 * | 107  | `CHOICE_VISIT_CLOSED`            | `visitId`        | 409    |
 *
 * Rule 108 — deferred work is not billed today — is enforced where lines are
 * added (`billing/add-line.ts`), and reads the rows this command writes.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { choiceFieldsRefusal, type Choice, type ChoiceFields } from './domain/chair-choice.js'
import {
  CLOSED_VISIT_STATUSES,
  getChoiceVisit,
  insertChairChoice,
  patientOfProcedure,
  patientOfTask,
} from './visits.repository.js'

export type RecordChairChoiceInput = { visitId: string } & ChoiceFields

export interface RecordChairChoiceDeps {
  input: RecordChairChoiceInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface RecordedChairChoice {
  id: string
  visitId: string
  choice: Choice
  decidedAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

export function recordChairChoice({ input, tx, clock, ids, staffId }: RecordChairChoiceDeps): RecordedChairChoice {
  const note = input.note?.trim() ? input.note.trim() : null
  const fields = { ...input, note }
  const refusal = choiceFieldsRefusal(fields)
  if (refusal !== null) throw unprocessable(refusal.code, undefined, refusal.field)

  return tx.write((t) => {
    const visit = getChoiceVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')

    if (input.procedureId !== null) {
      const owner = patientOfProcedure(t, input.procedureId)
      if (owner === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'procedureId')
      // Rule 105.
      if (owner !== visit.patient_id) throw unprocessable('CHOICE_PROCEDURE_OTHER_PATIENT', undefined, 'procedureId')
    }
    if (input.followUpTaskId !== null) {
      const owner = patientOfTask(t, input.followUpTaskId)
      if (owner === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'followUpTaskId')
      // Rule 106.
      if (owner !== visit.patient_id) throw unprocessable('CHOICE_TASK_OTHER_PATIENT', undefined, 'followUpTaskId')
    }
    // Rule 107.
    if (CLOSED.has(visit.status)) throw conflict('CHOICE_VISIT_CLOSED', undefined, 'visitId')

    const recorded: RecordedChairChoice = { id: ids.next(), visitId: visit.id, choice: input.choice, decidedAt: clock.now() }
    insertChairChoice(t, { ...fields, id: recorded.id, decidedBy: staffId, decidedAt: recorded.decidedAt })
    return recorded
  })
}
