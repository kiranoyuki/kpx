/**
 * Open a follow-up task: work that must happen after the patient leaves, with
 * a named owner and a due time (slices S11 and S12). It comes from closing a
 * visit (`VisitClose`), from a handover, from a still-considering choice at
 * the chair, or is opened by hand (`Manual`).
 *
 * The patient is named by person, or taken from the visit. Checked in rule
 * order:
 *
 * | Rule | Code                              | Field      | When |
 * |------|-----------------------------------|------------|------|
 * | —    | `REQUIRED_FIELD_MISSING`          | `visitId` / `personId` | a VisitClose or still-considering task names no visit; a task names nobody |
 * | —    | `REFERENCED_ROW_MISSING`          | `visitId` / `personId` | no such visit; the person has no patient record |
 * | —    | `VISIT_NOT_OPEN`                  | `visitId`  | a VisitClose task on a closed visit |
 * | 124  | `FOLLOW_UP_PATIENT_MISMATCH`      | `personId` | the visit is someone else's |
 * | 125  | `FOLLOW_UP_OWNER_NOT_ACTIVE`      | `ownerId`  | the owner is not working now (no staff portal) |
 * | 126  | `FOLLOW_UP_CONSIDERING_NO_CHOICE` | `visitId`  | a still-considering task, but the visit records no still-considering choice the patient agreed to be contacted about |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { instantOfSlot, type LocalDate, type LocalTime } from '../../shared/time.js'
import type { SOURCES } from './domain/follow-up.js'
import { hasConsideringWithContact, insertTask, patientProfileOf, visitPerson } from './follow-ups.repository.js'
import { CLOSED_VISIT_STATUSES, isOwnerEligible } from './visits.repository.js'

export const TASK_TYPES = [
  'AfterCareCall', 'LabFollowUp', 'PaymentFollowUp', 'UnconfirmedTransfer', 'NewTreatmentQuote', 'Other',
] as const
export type TaskType = (typeof TASK_TYPES)[number]
export type Source = (typeof SOURCES)[number]

export interface OpenFollowUpTaskInput {
  /** The patient, by person (`app_user`) id; null takes the visit's. */
  personId: string | null
  visitId: string | null
  source: Source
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
  visitId: string | null
  taskType: TaskType
  status: 'Open'
  dueAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)
const NEEDS_VISIT: ReadonlySet<Source> = new Set(['VisitClose', 'StillConsidering'])

export function openFollowUpTask({ input, tx, clock, ids, staffId }: OpenFollowUpTaskDeps): OpenedTask {
  if (input.visitId === null && NEEDS_VISIT.has(input.source)) throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'visitId')
  if (input.visitId === null && input.personId === null) throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'personId')

  return tx.write((t) => {
    const visit = input.visitId === null ? undefined : visitPerson(t, input.visitId)
    if (input.visitId !== null && visit === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'visitId')
    if (input.source === 'VisitClose' && visit !== undefined && CLOSED.has(visit.status)) {
      throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
    }
    // Rule 124.
    if (visit !== undefined && input.personId !== null && visit.person_id !== input.personId) {
      throw unprocessable('FOLLOW_UP_PATIENT_MISMATCH', undefined, 'personId')
    }
    const patientId = patientProfileOf(t, input.personId ?? (visit as { person_id: string }).person_id)
    if (patientId === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, input.personId === null ? 'visitId' : 'personId')
    // Rule 125.
    if (!isOwnerEligible(t, input.ownerId)) throw unprocessable('FOLLOW_UP_OWNER_NOT_ACTIVE', undefined, 'ownerId')
    // Rule 126.
    if (input.source === 'StillConsidering' && !hasConsideringWithContact(t, input.visitId as string)) {
      throw unprocessable('FOLLOW_UP_CONSIDERING_NO_CHOICE', undefined, 'visitId')
    }

    const task: OpenedTask = {
      id: ids.next(), visitId: input.visitId, taskType: input.taskType, status: 'Open',
      dueAt: instantOfSlot(input.dueDate, input.dueTime),
    }
    insertTask(t, {
      ...task,
      patientId,
      source: input.source,
      title: input.title.trim(),
      instructions: input.instructions?.trim() || null,
      ownerId: input.ownerId,
      createdBy: staffId,
      createdAt: clock.now(),
    })
    return task
  })
}
