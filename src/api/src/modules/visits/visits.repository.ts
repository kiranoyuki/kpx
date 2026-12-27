/**
 * SQL for the visit-operations module (module 12). Everything takes a `Tx`, so
 * the caller decides whether it runs inside a transaction (`conventions.md` §3).
 */

import { sql, type Tx } from '@kpx/db'

/** A visit is open until it is Closed or the patient left without being seen. */
export const CLOSED_VISIT_STATUSES = ['Closed', 'LeftWithoutBeingSeen'] as const

export interface PersonRow {
  id: string
  full_name: string
}

export interface AppointmentForVisitRow {
  id: string
  person_id: string
  chair_id: string | null
  status: string
}

export interface NewVisit {
  id: string
  personId: string
  appointmentId: string | null
  chairId: string | null
  source: 'Booked' | 'WalkIn'
  arrivedAt: string
  reason: string
  path: string | null
  waitingArea: string | null
  openedBy: string
  notes: string | null
}

export interface QueueRow {
  visit_id: string
  queue_position: number
  patient: string
  phone: string
  source: string
  arrived_at: string
  status: string
  path: string | null
  waiting_area: string | null
  appointment_id: string | null
  scheduled_at: string | null
  chair: string | null
  blocking_reason: string | null
  blocking_owner: string | null
  expected_ready_at: string | null
  /** Who checked the patient in (`visit.opened_by`), by name (slice S14). */
  checked_in_by: string
}

export function getPerson(tx: Tx, id: string): PersonRow | undefined {
  return tx.get<PersonRow>(tx.qb.selectFrom('app_user').select(['id', 'full_name']).where('id', '=', id))
}

export function getAppointmentForVisit(tx: Tx, id: string): AppointmentForVisitRow | undefined {
  return tx.get<AppointmentForVisitRow>(
    tx.qb.selectFrom('appointment').select(['id', 'person_id', 'chair_id', 'status']).where('id', '=', id),
  )
}

/** The person's open visit, if they are already on the queue. */
export function openVisitOfPerson(tx: Tx, personId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb
      .selectFrom('visit')
      .select('id')
      .where('person_id', '=', personId)
      .where('status', 'not in', CLOSED_VISIT_STATUSES),
  )
}

/** Everyone with an open visit, first come first. */
export function openVisitPeople(tx: Tx): Array<{ person_id: string; full_name: string; phone: string; status: string }> {
  return tx.all(
    tx.qb
      .selectFrom('visit as v')
      .innerJoin('app_user as p', 'p.id', 'v.person_id')
      .select(['v.person_id as person_id', 'p.full_name as full_name', 'p.phone as phone', 'v.status as status'])
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES)
      .orderBy(sql`datetime(v.arrived_at)`)
      .orderBy('v.id'),
  )
}

/** Any visit, open or closed, that already attended this appointment. */
export function visitOfAppointment(tx: Tx, appointmentId: string): { id: string; status: string } | undefined {
  return tx.get<{ id: string; status: string }>(
    tx.qb.selectFrom('visit').select(['id', 'status']).where('appointment_id', '=', appointmentId),
  )
}

export function insertVisit(tx: Tx, v: NewVisit): void {
  tx.run(
    tx.qb.insertInto('visit').values({
      id: v.id,
      person_id: v.personId,
      appointment_id: v.appointmentId,
      chair_id: v.chairId,
      source: v.source,
      arrived_at: v.arrivedAt,
      reason: v.reason,
      path: v.path,
      waiting_area: v.waitingArea,
      opened_by: v.openedBy,
      notes: v.notes,
    }),
  )
}

/** The reception queue, oldest arrival first (`v_visit_queue`), with who checked each patient in. */
export function listQueue(tx: Tx): QueueRow[] {
  return tx.all<QueueRow>(
    tx.qb
      .selectFrom('v_visit_queue as q')
      .innerJoin('visit as v', 'v.id', 'q.visit_id')
      .innerJoin('app_user as ob', 'ob.id', 'v.opened_by')
      .selectAll('q')
      .select('ob.full_name as checked_in_by')
      .orderBy('q.queue_position'),
  )
}

// ---- Waits (slice S7.3) -----------------------------------------------------

export interface VisitStatusRow {
  id: string
  status: string
  chair_id: string | null
  appointment_id: string | null
}

export interface NewWait {
  id: string
  visitId: string
  reason: string
  detail: string | null
  ownerId: string
  startedAt: string
  expectedReadyAt: string | null
  blocksChair: boolean
}

export interface WaitRow {
  id: string
  visit_id: string
  resolved_at: string | null
}

export interface OpenWaitRow {
  id: string
  visit_id: string
  reason: string
  detail: string | null
  owner: string
  started_at: string
  expected_ready_at: string | null
  blocks_chair: number
}

export interface OwnerRow {
  id: string
  full_name: string
  role: string
}

export function getVisit(tx: Tx, id: string): VisitStatusRow | undefined {
  return tx.get<VisitStatusRow>(tx.qb.selectFrom('visit').select(['id', 'status', 'chair_id', 'appointment_id']).where('id', '=', id))
}

export function insertWait(tx: Tx, w: NewWait): void {
  tx.run(
    tx.qb.insertInto('visit_wait').values({
      id: w.id,
      visit_id: w.visitId,
      reason: w.reason,
      detail: w.detail,
      owner_id: w.ownerId,
      started_at: w.startedAt,
      expected_ready_at: w.expectedReadyAt,
      blocks_chair: w.blocksChair ? 1 : 0,
    }),
  )
}

export function getWait(tx: Tx, id: string): WaitRow | undefined {
  return tx.get<WaitRow>(tx.qb.selectFrom('visit_wait').select(['id', 'visit_id', 'resolved_at']).where('id', '=', id))
}

export function resolveWait(tx: Tx, id: string, by: string, at: string, note: string): void {
  tx.run(
    tx.qb
      .updateTable('visit_wait')
      .set({ resolved_at: at, resolved_by: by, resolution_note: note })
      .where('id', '=', id)
      .where('resolved_at', 'is', null),
  )
}

/** Every unresolved wait on an open visit, oldest first — what the board lists per row. */
export function listOpenWaits(tx: Tx): OpenWaitRow[] {
  return tx.all<OpenWaitRow>(
    tx.qb
      .selectFrom('visit_wait as w')
      .innerJoin('visit as v', 'v.id', 'w.visit_id')
      .innerJoin('app_user as o', 'o.id', 'w.owner_id')
      .select([
        'w.id', 'w.visit_id', 'w.reason', 'w.detail', 'o.full_name as owner',
        'w.started_at', 'w.expected_ready_at', 'w.blocks_chair',
      ])
      .where('w.resolved_at', 'is', null)
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES)
      .orderBy('w.started_at')
      .orderBy('w.id'),
  )
}

/** Who can own a wait: anyone who reaches the staff portal today. */
export function listOwners(tx: Tx): OwnerRow[] {
  return tx.all<OwnerRow>(
    tx.qb
      .selectFrom('v_portal_access')
      .select(['id', 'full_name', 'role'])
      .where('staff_portal', '=', 'yes')
      .orderBy('full_name'),
  )
}

export function isOwnerEligible(tx: Tx, userId: string): boolean {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('v_portal_access').select('id').where('id', '=', userId).where('staff_portal', '=', 'yes'),
  ) !== undefined
}

// ---- Chair readiness (slice S8.1) -------------------------------------------

export interface AppointmentForReadinessRow {
  id: string
  chair_id: string | null
  status: string
  scheduled_at: string
}

export interface ReadinessRow {
  id: string
  appointment_id: string
  status: string
  ready_at: string | null
}

export interface ReadinessWrite {
  appointmentId: string
  chairId: string
  status: string
  checkedBy: string
  checkedAt: string
  blockerReason: string | null
  blockerOwnerId: string | null
  expectedReadyAt: string | null
  readyAt: string | null
  note: string | null
}

/** One booked appointment on a day, with its readiness check if there is one. */
export interface ReadinessBoardRow {
  appointment_id: string
  scheduled_at: string
  duration_minutes: number
  appointment_status: string
  patient: string
  doctor: string
  appointment_chair_id: string | null
  appointment_chair: string | null
  readiness_id: string | null
  readiness_chair: string | null
  status: string | null
  checked_by: string | null
  checked_at: string | null
  blocker_reason: string | null
  blocker_owner_id: string | null
  blocker_owner: string | null
  expected_ready_at: string | null
  ready_at: string | null
  note: string | null
}

/** The readiness of an open visit's appointment, for the queue badge. */
export interface QueueReadinessRow {
  visit_id: string
  status: string
  blocker_reason: string | null
  blocker_owner: string | null
  expected_ready_at: string | null
}

export function getAppointmentForReadiness(tx: Tx, id: string): AppointmentForReadinessRow | undefined {
  return tx.get<AppointmentForReadinessRow>(
    tx.qb.selectFrom('appointment').select(['id', 'chair_id', 'status', 'scheduled_at']).where('id', '=', id),
  )
}

export function getReadinessOfAppointment(tx: Tx, appointmentId: string): ReadinessRow | undefined {
  return tx.get<ReadinessRow>(
    tx.qb
      .selectFrom('chair_readiness')
      .select(['id', 'appointment_id', 'status', 'ready_at'])
      .where('appointment_id', '=', appointmentId),
  )
}

const readinessColumns = (r: ReadinessWrite) => ({
  chair_id: r.chairId,
  status: r.status,
  checked_by: r.checkedBy,
  checked_at: r.checkedAt,
  blocker_reason: r.blockerReason,
  blocker_owner_id: r.blockerOwnerId,
  expected_ready_at: r.expectedReadyAt,
  ready_at: r.readyAt,
  note: r.note,
})

export function insertReadiness(tx: Tx, id: string, r: ReadinessWrite): void {
  tx.run(tx.qb.insertInto('chair_readiness').values({ id, appointment_id: r.appointmentId, ...readinessColumns(r) }))
}

export function updateReadiness(tx: Tx, id: string, r: ReadinessWrite): void {
  tx.run(tx.qb.updateTable('chair_readiness').set(readinessColumns(r)).where('id', '=', id))
}

/** Every appointment on a clinic day, earliest first, with its readiness check. */
export function listReadinessBoard(tx: Tx, date: string): ReadinessBoardRow[] {
  return tx.all<ReadinessBoardRow>(
    tx.qb
      .selectFrom('appointment as a')
      .innerJoin('app_user as u', 'u.id', 'a.person_id')
      .innerJoin('staff_profile as sd', 'sd.id', 'a.doctor_id')
      .innerJoin('app_user as du', 'du.id', 'sd.user_id')
      .leftJoin('chair as ac', 'ac.id', 'a.chair_id')
      .leftJoin('chair_readiness as cr', 'cr.appointment_id', 'a.id')
      .leftJoin('chair as rc', 'rc.id', 'cr.chair_id')
      .leftJoin('app_user as cb', 'cb.id', 'cr.checked_by')
      .leftJoin('app_user as bo', 'bo.id', 'cr.blocker_owner_id')
      .select([
        'a.id as appointment_id', 'a.scheduled_at', 'a.duration_minutes', 'a.status as appointment_status',
        'u.full_name as patient', 'du.full_name as doctor',
        'a.chair_id as appointment_chair_id', 'ac.code as appointment_chair',
        'cr.id as readiness_id', 'rc.code as readiness_chair', 'cr.status', 'cb.full_name as checked_by',
        'cr.checked_at', 'cr.blocker_reason', 'cr.blocker_owner_id', 'bo.full_name as blocker_owner', 'cr.expected_ready_at',
        'cr.ready_at', 'cr.note',
      ])
      .where(sql<boolean>`date(a.scheduled_at) = ${date}`)
      .orderBy('a.scheduled_at')
      .orderBy('ac.display_order'),
  )
}

/** Readiness for every open booked visit, keyed by visit. */
export function listQueueReadiness(tx: Tx): QueueReadinessRow[] {
  return tx.all<QueueReadinessRow>(
    tx.qb
      .selectFrom('visit as v')
      .innerJoin('chair_readiness as cr', 'cr.appointment_id', 'v.appointment_id')
      .leftJoin('app_user as bo', 'bo.id', 'cr.blocker_owner_id')
      .select(['v.id as visit_id', 'cr.status', 'cr.blocker_reason', 'bo.full_name as blocker_owner', 'cr.expected_ready_at'])
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES),
  )
}

export function listChairs(tx: Tx): Array<{ id: string; code: string }> {
  return tx.all<{ id: string; code: string }>(
    tx.qb.selectFrom('chair').select(['id', 'code']).orderBy('display_order'),
  )
}

// ---- Handover to the chair (slice S8.3) -------------------------------------

export interface HandoverRow {
  id: string
  visitId: string
  kind: string
  fromUserId: string
  toUserId: string | null
  toRole: string | null
  status: string
}

export interface NewHandover {
  id: string
  visitId: string
  kind: 'ToChair' | 'ToDesk'
  fromUserId: string
  toUserId: string | null
  toRole: string | null
  sentAt: string
}

export interface PendingHandoverRow {
  id: string
  visit_id: string
  kind: string
  patient: string
  chair: string | null
  scheduled_at: string | null
  from_name: string
  to_name: string | null
  to_role: string | null
  sent_at: string
}

/** The facts `domain/chair-entry.ts` decides on, read for one visit. */
export interface ChairEntryRow {
  booked: boolean
  readinessStatus: string | null
  toChairAccepted: boolean
  newIssueReported: boolean
  assessmentRequested: boolean
  openAssessmentWaits: number
}

export function setVisitChair(tx: Tx, visitId: string, chairId: string): void {
  tx.run(tx.qb.updateTable('visit').set({ chair_id: chairId }).where('id', '=', visitId))
}

export function chairExists(tx: Tx, id: string): boolean {
  return tx.get<{ id: string }>(tx.qb.selectFrom('chair').select('id').where('id', '=', id)) !== undefined
}

/** The visit sitting in this chair right now. */
export function visitInChair(tx: Tx, chairId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(tx.qb.selectFrom('visit').select('id').where('chair_id', '=', chairId).where('status', '=', 'InChair'))
}

export function setVisitStatus(tx: Tx, visitId: string, status: string): void {
  tx.run(tx.qb.updateTable('visit').set({ status }).where('id', '=', visitId))
}

export function markNewIssue(tx: Tx, visitId: string, at: string): void {
  tx.run(
    tx.qb
      .updateTable('visit')
      .set({ new_issue_reported: 1, assessment_requested: 1, assessment_requested_at: at })
      .where('id', '=', visitId),
  )
}

export function chairEntryFactsOf(tx: Tx, visitId: string): ChairEntryRow {
  const v = tx.get<{ appointment_id: string | null; new_issue_reported: number; assessment_requested: number }>(
    tx.qb.selectFrom('visit').select(['appointment_id', 'new_issue_reported', 'assessment_requested']).where('id', '=', visitId),
  )
  if (v === undefined) throw new Error(`visit ${visitId} vanished inside its own write`)
  const readiness =
    v.appointment_id === null ? undefined : getReadinessOfAppointment(tx, v.appointment_id)
  const accepted = tx.get<{ id: string }>(
    tx.qb.selectFrom('visit_handover').select('id')
      .where('visit_id', '=', visitId).where('kind', '=', 'ToChair').where('status', '=', 'Accepted'),
  )
  const open = tx.get<{ n: number }>(
    tx.qb.selectFrom('visit_wait').select((eb) => eb.fn.countAll<number>().as('n'))
      .where('visit_id', '=', visitId).where('reason', '=', 'NewIssueAssessment').where('resolved_at', 'is', null),
  )
  return {
    booked: v.appointment_id !== null,
    readinessStatus: readiness?.status ?? null,
    toChairAccepted: accepted !== undefined,
    newIssueReported: v.new_issue_reported === 1,
    assessmentRequested: v.assessment_requested === 1,
    openAssessmentWaits: Number(open?.n ?? 0),
  }
}

export function pendingHandover(tx: Tx, visitId: string, kind: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('visit_handover').select('id')
      .where('visit_id', '=', visitId).where('kind', '=', kind).where('status', '=', 'Pending'),
  )
}

export function insertHandover(tx: Tx, h: NewHandover): void {
  tx.run(
    tx.qb.insertInto('visit_handover').values({
      id: h.id,
      visit_id: h.visitId,
      kind: h.kind,
      from_user_id: h.fromUserId,
      to_user_id: h.toUserId,
      to_role: h.toRole,
      sent_at: h.sentAt,
    }),
  )
}

export function getHandover(tx: Tx, id: string): HandoverRow | undefined {
  return tx.get<HandoverRow>(
    tx.qb
      .selectFrom('visit_handover')
      .select([
        'id', 'visit_id as visitId', 'kind', 'from_user_id as fromUserId',
        'to_user_id as toUserId', 'to_role as toRole', 'status',
      ])
      .where('id', '=', id),
  )
}

export function acceptHandoverRow(tx: Tx, id: string, by: string, at: string): void {
  tx.run(
    tx.qb.updateTable('visit_handover')
      .set({ status: 'Accepted', accepted_by: by, accepted_at: at })
      .where('id', '=', id).where('status', '=', 'Pending'),
  )
}

export function declineHandoverRow(tx: Tx, id: string, reason: string): void {
  tx.run(
    tx.qb.updateTable('visit_handover')
      .set({ status: 'Declined', declined_reason: reason })
      .where('id', '=', id).where('status', '=', 'Pending'),
  )
}

/** Every ticket still waiting for an answer, on open visits, oldest first. */
export function listPendingHandovers(tx: Tx): PendingHandoverRow[] {
  return tx.all<PendingHandoverRow>(
    tx.qb
      .selectFrom('visit_handover as h')
      .innerJoin('visit as v', 'v.id', 'h.visit_id')
      .innerJoin('app_user as p', 'p.id', 'v.person_id')
      .innerJoin('app_user as f', 'f.id', 'h.from_user_id')
      .leftJoin('app_user as t', 't.id', 'h.to_user_id')
      .leftJoin('chair as c', 'c.id', 'v.chair_id')
      .leftJoin('appointment as a', 'a.id', 'v.appointment_id')
      .select([
        'h.id', 'h.visit_id', 'h.kind', 'p.full_name as patient', 'c.code as chair', 'a.scheduled_at',
        'f.full_name as from_name', 't.full_name as to_name', 'h.to_role', 'h.sent_at',
      ])
      .where('h.status', '=', 'Pending')
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES)
      .orderBy('h.sent_at')
      .orderBy('h.id'),
  )
}

// ---- Staff change mid-visit (slice S8.5) ------------------------------------

export interface StaffMemberRow {
  staff_id: string
  user_id: string
  full_name: string
  role: string
  employment_status: string
}

export interface StaffChangeRow {
  id: string
  visit_id: string
  to_user_id: string
  status: string
  visit_status: string
}

export interface NewStaffChange {
  id: string
  visitId: string
  role: string
  fromStaffId: string
  toStaffId: string
  reason: string
  workInProgressNote: string | null
  pendingNote: string | null
  requestedBy: string
  requestedAt: string
}

export interface PendingStaffChangeRow {
  id: string
  visit_id: string
  role: string
  from_name: string
  to_name: string
  to_user_id: string
  reason: string
  pending_note: string | null
  requested_at: string
}

const staffMember = (tx: Tx) =>
  tx.qb
    .selectFrom('staff_profile as s')
    .innerJoin('app_user as u', 'u.id', 's.user_id')
    .select(['s.id as staff_id', 's.user_id', 'u.full_name', 'u.role', 's.employment_status'])

export function getStaffMember(tx: Tx, staffId: string): StaffMemberRow | undefined {
  return tx.get<StaffMemberRow>(staffMember(tx).where('s.id', '=', staffId))
}

/** Doctors and assistants who can take over now: working, with the staff portal. */
export function listHandoverStaff(tx: Tx): StaffMemberRow[] {
  return tx.all<StaffMemberRow>(
    staffMember(tx)
      .where('u.role', 'in', ['Doctor', 'Assistant'])
      .where('s.employment_status', 'in', ['Active', 'Intern'])
      .where('u.status', '=', 'Active')
      .orderBy('u.role')
      .orderBy('u.full_name'),
  )
}

export function pendingStaffChange(tx: Tx, visitId: string, role: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('visit_staff_change').select('id')
      .where('visit_id', '=', visitId).where('role', '=', role).where('status', '=', 'Pending'),
  )
}

export function insertStaffChange(tx: Tx, c: NewStaffChange): void {
  tx.run(
    tx.qb.insertInto('visit_staff_change').values({
      id: c.id,
      visit_id: c.visitId,
      role: c.role,
      from_staff_id: c.fromStaffId,
      to_staff_id: c.toStaffId,
      reason: c.reason,
      work_in_progress_note: c.workInProgressNote,
      pending_note: c.pendingNote,
      requested_by: c.requestedBy,
      requested_at: c.requestedAt,
    }),
  )
}

export function getStaffChange(tx: Tx, id: string): StaffChangeRow | undefined {
  return tx.get<StaffChangeRow>(
    tx.qb
      .selectFrom('visit_staff_change as c')
      .innerJoin('staff_profile as s', 's.id', 'c.to_staff_id')
      .innerJoin('visit as v', 'v.id', 'c.visit_id')
      .select(['c.id', 'c.visit_id', 's.user_id as to_user_id', 'c.status', 'v.status as visit_status'])
      .where('c.id', '=', id),
  )
}

export function answerStaffChange(tx: Tx, id: string, answer: { acceptedAt: string } | { declinedReason: string }): void {
  tx.run(
    tx.qb
      .updateTable('visit_staff_change')
      .set('acceptedAt' in answer
        ? { status: 'Accepted', accepted_at: answer.acceptedAt }
        : { status: 'Declined', declined_reason: answer.declinedReason })
      .where('id', '=', id)
      .where('status', '=', 'Pending'),
  )
}

/** Changes waiting for the incoming person, on open visits, oldest first. */
export function listPendingStaffChanges(tx: Tx): PendingStaffChangeRow[] {
  return tx.all<PendingStaffChangeRow>(
    tx.qb
      .selectFrom('visit_staff_change as c')
      .innerJoin('visit as v', 'v.id', 'c.visit_id')
      .innerJoin('staff_profile as fs', 'fs.id', 'c.from_staff_id')
      .innerJoin('app_user as fu', 'fu.id', 'fs.user_id')
      .innerJoin('staff_profile as ts', 'ts.id', 'c.to_staff_id')
      .innerJoin('app_user as tu', 'tu.id', 'ts.user_id')
      .select([
        'c.id', 'c.visit_id', 'c.role', 'fu.full_name as from_name', 'tu.full_name as to_name',
        'ts.user_id as to_user_id', 'c.reason', 'c.pending_note', 'c.requested_at',
      ])
      .where('c.status', '=', 'Pending')
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES)
      .orderBy('c.requested_at')
      .orderBy('c.id'),
  )
}

// ---- The at-chair choices (slice S9) ----------------------------------------

export interface ChoiceVisitRow {
  id: string
  status: string
  patient_id: string | null
  patient: string
  checked_in_by: string
}

export interface NewChairChoice {
  id: string
  visitId: string
  procedureId: string | null
  choice: string
  decidedBy: string
  decidedAt: string
  patientConsent: boolean
  contactAgreed: boolean
  quotedAmountVnd: number | null
  followUpTaskId: string | null
  note: string | null
}

export interface ChairChoiceRow {
  id: string
  choice: string
  procedure_id: string | null
  service: string | null
  quoted_amount_vnd: number | null
  patient_consent: number
  contact_agreed: number
  follow_up_task_id: string | null
  decided_by: string
  decided_at: string
  note: string | null
}

export interface PatientProcedureRow {
  id: string
  service: string
  status: string
  plan: string
}

/** The visit, and the patient profile its person has (a choice is about their work). */
export function getChoiceVisit(tx: Tx, visitId: string): ChoiceVisitRow | undefined {
  return tx.get<ChoiceVisitRow>(
    tx.qb
      .selectFrom('visit as v')
      .innerJoin('app_user as u', 'u.id', 'v.person_id')
      .leftJoin('patient_profile as pp', 'pp.user_id', 'v.person_id')
      .innerJoin('app_user as ob', 'ob.id', 'v.opened_by')
      .select(['v.id', 'v.status', 'pp.id as patient_id', 'u.full_name as patient', 'ob.full_name as checked_in_by'])
      .where('v.id', '=', visitId),
  )
}

export function patientOfProcedure(tx: Tx, procedureId: string): string | undefined {
  return tx.get<{ patient_id: string }>(
    tx.qb
      .selectFrom('treatment_procedure as p')
      .innerJoin('treatment_plan as tp', 'tp.id', 'p.treatment_plan_id')
      .select('tp.patient_id')
      .where('p.id', '=', procedureId),
  )?.patient_id
}

export function patientOfTask(tx: Tx, taskId: string): string | undefined {
  return tx.get<{ patient_id: string }>(
    tx.qb.selectFrom('follow_up_task').select('patient_id').where('id', '=', taskId),
  )?.patient_id
}

export function insertChairChoice(tx: Tx, c: NewChairChoice): void {
  tx.run(
    tx.qb.insertInto('chair_choice').values({
      id: c.id,
      visit_id: c.visitId,
      procedure_id: c.procedureId,
      choice: c.choice,
      decided_by: c.decidedBy,
      decided_at: c.decidedAt,
      patient_consent: c.patientConsent ? 1 : 0,
      contact_agreed: c.contactAgreed ? 1 : 0,
      quoted_amount_vnd: c.quotedAmountVnd,
      follow_up_task_id: c.followUpTaskId,
      note: c.note,
    }),
  )
}

/** The visit's choices with the service and who recorded them (`v_chair_choice`'s shape). */
export function listChairChoices(tx: Tx, visitId: string): ChairChoiceRow[] {
  return tx.all<ChairChoiceRow>(
    tx.qb
      .selectFrom('chair_choice as cc')
      .innerJoin('app_user as rec', 'rec.id', 'cc.decided_by')
      .leftJoin('treatment_procedure as pr', 'pr.id', 'cc.procedure_id')
      .leftJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select([
        'cc.id', 'cc.choice', 'cc.procedure_id', 'sc.name as service', 'cc.quoted_amount_vnd',
        'cc.patient_consent', 'cc.contact_agreed', 'cc.follow_up_task_id', 'rec.full_name as decided_by',
        'cc.decided_at', 'cc.note',
      ])
      .where('cc.visit_id', '=', visitId),
  )
}

/** The patient's planned work still to decide about: not finished, not skipped. */
export function listPatientProcedures(tx: Tx, patientId: string): PatientProcedureRow[] {
  return tx.all<PatientProcedureRow>(
    tx.qb
      .selectFrom('treatment_procedure as p')
      .innerJoin('treatment_plan as tp', 'tp.id', 'p.treatment_plan_id')
      .innerJoin('service_category as sc', 'sc.id', 'p.service_category_id')
      .select(['p.id', 'sc.name as service', 'p.status', 'tp.title as plan'])
      .where('tp.patient_id', '=', patientId)
      .where('tp.status', 'not in', ['Cancelled', 'Completed'])
      .where('p.status', 'not in', ['Completed', 'Skipped', 'Declined'])
      .orderBy('tp.id')
      .orderBy('p.sequence'),
  )
}

export function listOpenTasksOf(tx: Tx, patientId: string): Array<{ id: string; title: string }> {
  return tx.all<{ id: string; title: string }>(
    tx.qb
      .selectFrom('follow_up_task')
      .select(['id', 'title'])
      .where('patient_id', '=', patientId)
      .where('status', 'in', ['Open', 'InProgress'])
      .orderBy('due_at'),
  )
}
