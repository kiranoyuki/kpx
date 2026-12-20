/**
 * The desk opens a follow-up task at checkout (slice S11, source `VisitClose`):
 * work that must happen after the patient leaves, with a named owner and a
 * due time. A payment follow-up is how a visit closes with money still owed
 * (rule 96).
 *
 * The task's patient is the visit's patient; it is never typed in. This is the
 * minimal path S11 needs; S12 adds the other sources and their rules (124–126).
 *
 * | Rule | Code                     | Field     |
 * |------|--------------------------|-----------|
 * | —    | `REFERENCED_ROW_MISSING` | `ownerId` — not a staff member who can sign in; `visitId` — the visitor has no patient record |
 * | —    | `VISIT_NOT_OPEN`         | `visitId` |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { instantOfSlot, type LocalDate, type LocalTime } from '../../shared/time.js'
import { insertVisitTask } from './checkout.repository.js'
import { CLOSED_VISIT_STATUSES, getChoiceVisit, isOwnerEligible } from './visits.repository.js'

export const TASK_TYPES = [
  'AfterCareCall', 'LabFollowUp', 'PaymentFollowUp', 'UnconfirmedTransfer', 'NewTreatmentQuote', 'Other',
] as const
export type TaskType = (typeof TASK_TYPES)[number]

export interface OpenFollowUpTaskInput {
  visitId: string
  taskType: TaskType
  title: string
  instructions: string | null
  ownerId: string
  /** Clinic wall time; the API names the instant. */
  dueDate: LocalDate
  dueTime: LocalTime
}

export interface OpenFollowUpTaskDeps {
  input: OpenFollowUpTaskInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface OpenedTask {
  id: string
  visitId: string
  taskType: TaskType
  status: 'Open'
  dueAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

export function openFollowUpTask({ input, tx, clock, ids, staffId }: OpenFollowUpTaskDeps): OpenedTask {
  return tx.write((t) => {
    const visit = getChoiceVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (visit.patient_id === null) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'visitId')
    if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
    if (!isOwnerEligible(t, input.ownerId)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'ownerId')

    const task: OpenedTask = {
      id: ids.next(), visitId: visit.id, taskType: input.taskType, status: 'Open',
      dueAt: instantOfSlot(input.dueDate, input.dueTime),
    }
    insertVisitTask(t, {
      ...task,
      patientId: visit.patient_id,
      title: input.title.trim(),
      instructions: input.instructions?.trim() || null,
      ownerId: input.ownerId,
      createdBy: staffId,
      createdAt: clock.now(),
    })
    return task
  })
}
