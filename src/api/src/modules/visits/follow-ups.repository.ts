/**
 * SQL for follow-up tasks and contact attempts (slice S12). Timestamps come
 * back as stored; the seed's `datetime('now')` shape and the API's ISO shape
 * are put in one order in TypeScript (`instantOfStored`), never by SQL text.
 */

import type { Tx } from '@kpx/db'

import { compare, instantOfStored } from '../../shared/time.js'

export interface TaskRow {
  id: string
  patient_id: string
  person_id: string
  patient: string
  visit_id: string | null
  source: string
  task_type: string
  title: string
  instructions: string | null
  owner_id: string
  owner: string
  due_at: string
  status: string
  created_by: string
  created_at: string
  completed_at: string | null
  outcome: string | null
  cancelled_reason: string | null
}

export interface AttemptRow {
  id: string
  task_id: string
  attempted_at: string
  attempted_by: string
  channel: string
  outcome: string
  note: string | null
  next_attempt_at: string | null
}

export interface NewTask {
  id: string
  patientId: string
  visitId: string | null
  source: string
  taskType: string
  title: string
  instructions: string | null
  ownerId: string
  dueAt: string
  createdBy: string
  createdAt: string
}

export interface NewAttempt {
  id: string
  taskId: string
  attemptedAt: string
  attemptedBy: string
  channel: string
  outcome: string
  note: string | null
  nextAttemptAt: string | null
}

const tasks = (tx: Tx) =>
  tx.qb
    .selectFrom('follow_up_task as ft')
    .innerJoin('patient_profile as pp', 'pp.id', 'ft.patient_id')
    .innerJoin('app_user as p', 'p.id', 'pp.user_id')
    .innerJoin('app_user as o', 'o.id', 'ft.owner_id')
    .innerJoin('app_user as cb', 'cb.id', 'ft.created_by')
    .select([
      'cb.full_name as created_by',
      'ft.id', 'ft.patient_id', 'pp.user_id as person_id', 'p.full_name as patient', 'ft.visit_id', 'ft.source',
      'ft.task_type', 'ft.title', 'ft.instructions', 'ft.owner_id', 'o.full_name as owner', 'ft.due_at', 'ft.status',
      'ft.created_at', 'ft.completed_at', 'ft.outcome', 'ft.cancelled_reason',
    ])

export function getTask(tx: Tx, id: string): TaskRow | undefined {
  return tx.get<TaskRow>(tasks(tx).where('ft.id', '=', id))
}

/** Every task, or only those still open; the caller orders them (overdue needs the clock). */
export function listTasks(tx: Tx, openOnly: boolean): TaskRow[] {
  const q = tasks(tx)
  return tx.all<TaskRow>(openOnly ? q.where('ft.status', 'in', ['Open', 'InProgress']) : q)
}

/** A task's attempts, newest first. */
export function listAttempts(tx: Tx, taskId: string): Array<AttemptRow & { attempted_by_name: string }> {
  const rows = tx.all<AttemptRow & { attempted_by_name: string }>(
    tx.qb
      .selectFrom('contact_attempt as ca')
      .innerJoin('app_user as u', 'u.id', 'ca.attempted_by')
      .select([
        'ca.id', 'ca.task_id', 'ca.attempted_at', 'ca.attempted_by', 'u.full_name as attempted_by_name',
        'ca.channel', 'ca.outcome', 'ca.note', 'ca.next_attempt_at',
      ])
      .where('ca.task_id', '=', taskId),
  )
  return rows.sort((a, b) =>
    compare(instantOfStored(b.attempted_at), instantOfStored(a.attempted_at)) || compare(b.id, a.id))
}

export function insertTask(tx: Tx, t: NewTask): void {
  tx.run(
    tx.qb.insertInto('follow_up_task').values({
      id: t.id,
      patient_id: t.patientId,
      visit_id: t.visitId,
      source: t.source,
      task_type: t.taskType,
      title: t.title,
      instructions: t.instructions,
      owner_id: t.ownerId,
      due_at: t.dueAt,
      created_by: t.createdBy,
      created_at: t.createdAt,
    }),
  )
}

export function insertAttempt(tx: Tx, a: NewAttempt): void {
  tx.run(
    tx.qb.insertInto('contact_attempt').values({
      id: a.id,
      task_id: a.taskId,
      attempted_at: a.attemptedAt,
      attempted_by: a.attemptedBy,
      channel: a.channel,
      outcome: a.outcome,
      note: a.note,
      next_attempt_at: a.nextAttemptAt,
    }),
  )
}

export function setTaskStatus(
  tx: Tx,
  id: string,
  to: { status: 'InProgress' } | { status: 'Done'; completedAt: string; outcome: string } | { status: 'Cancelled'; reason: string },
): void {
  const set =
    to.status === 'Done' ? { status: 'Done', completed_at: to.completedAt, outcome: to.outcome }
      : to.status === 'Cancelled' ? { status: 'Cancelled', cancelled_reason: to.reason }
        : { status: 'InProgress' }
  tx.run(tx.qb.updateTable('follow_up_task').set(set).where('id', '=', id).where('status', 'in', ['Open', 'InProgress']))
}

/** The person a patient profile belongs to, by person (`app_user`) id. */
export function patientProfileOf(tx: Tx, personId: string): string | undefined {
  return tx.get<{ id: string }>(tx.qb.selectFrom('patient_profile').select('id').where('user_id', '=', personId))?.id
}

export function visitPerson(tx: Tx, visitId: string): { person_id: string; status: string } | undefined {
  return tx.get<{ person_id: string; status: string }>(
    tx.qb.selectFrom('visit').select(['person_id', 'status']).where('id', '=', visitId),
  )
}

/** Rule 126: the visit records a still-considering choice, with the patient's consent to be contacted. */
export function hasConsideringWithContact(tx: Tx, visitId: string): boolean {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('chair_choice').select('id')
      .where('visit_id', '=', visitId).where('choice', '=', 'Considering').where('contact_agreed', '=', 1),
  ) !== undefined
}

// ---- The end-of-shift sweep (slice S12) -------------------------------------

export interface SweepWaitRow {
  id: string
  visit_id: string
  patient: string
  reason: string
  detail: string | null
  owner: string
  expected_ready_at: string | null
}

/** Every unresolved wait on an open visit, with the patient's name. */
export function listSweepWaits(tx: Tx): SweepWaitRow[] {
  return tx.all<SweepWaitRow>(
    tx.qb
      .selectFrom('visit_wait as w')
      .innerJoin('visit as v', 'v.id', 'w.visit_id')
      .innerJoin('app_user as p', 'p.id', 'v.person_id')
      .innerJoin('app_user as o', 'o.id', 'w.owner_id')
      .select(['w.id', 'w.visit_id', 'p.full_name as patient', 'w.reason', 'w.detail', 'o.full_name as owner', 'w.expected_ready_at'])
      .where('w.resolved_at', 'is', null)
      .where('v.status', 'not in', ['Closed', 'LeftWithoutBeingSeen']),
  )
}
