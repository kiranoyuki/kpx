/**
 * SQL for the scheduling module. Kept in one file so the use cases read as
 * orchestration and a shared query cannot drift between them.
 *
 * Everything here takes a `Tx` rather than the database handle: the caller
 * decides whether it is inside a transaction (`conventions.md` §3).
 */

import { sql, type Tx } from '@kpx/db'

export interface ChairRow {
  id: string
  code: string
  status: string
}

export interface StaffRow {
  id: string
  user_id: string
  employment_status: string
}

export interface OccupyingRow {
  scheduled_at: string
  duration_minutes: number
}

export interface NewAppointment {
  id: string
  personId: string
  doctorId: string
  chairId: string | null
  assistantId: string | null
  scheduledAt: string
  durationMinutes: number
  type: string
  notes: string | null
  createdBy: string
  createdAt: string
  /** FrontDesk unless said otherwise; a booked online request is Online (slice S17). */
  bookingChannel?: 'FrontDesk' | 'Online' | 'Phone'
  /** The receptionist whose follow-up contact produced this booking: their KPI credit (slice S20.3). */
  followedUpBy?: string | null
}

/**
 * Appointments that occupy time. Cancelled and NoShow release their slot
 * (module-03 header; the old overlap triggers said the same), so they are
 * excluded here, in the one place both overlap checks read.
 */
const OCCUPYING = sql<boolean>`status NOT IN ('Cancelled', 'NoShow')`

export function getChair(tx: Tx, id: string): ChairRow | undefined {
  return tx.get<ChairRow>(
    tx.qb.selectFrom('chair').select(['id', 'code', 'status']).where('id', '=', id),
  )
}

export function getStaffProfile(tx: Tx, id: string): StaffRow | undefined {
  return tx.get<StaffRow>(
    tx.qb
      .selectFrom('staff_profile')
      .select(['id', 'user_id', 'employment_status'])
      .where('id', '=', id),
  )
}

export function personExists(tx: Tx, id: string): boolean {
  return (
    tx.get<{ id: string }>(tx.qb.selectFrom('app_user').select('id').where('id', '=', id)) !==
    undefined
  )
}

export function hasStaffPortalAccess(tx: Tx, userId: string): boolean {
  return (
    tx.get<{ id: string }>(
      tx.qb
        .selectFrom('v_portal_access')
        .select('id')
        .where('id', '=', userId)
        .where('staff_portal', '=', 'yes'),
    ) !== undefined
  )
}

export function occupyingForChair(tx: Tx, chairId: string): OccupyingRow[] {
  return tx.all<OccupyingRow>(
    tx.qb
      .selectFrom('appointment')
      .select(['scheduled_at', 'duration_minutes'])
      .where('chair_id', '=', chairId)
      .where(OCCUPYING),
  )
}

export function occupyingForDoctor(tx: Tx, doctorId: string): OccupyingRow[] {
  return tx.all<OccupyingRow>(
    tx.qb
      .selectFrom('appointment')
      .select(['scheduled_at', 'duration_minutes'])
      .where('doctor_id', '=', doctorId)
      .where(OCCUPYING),
  )
}

export function insertAppointment(tx: Tx, appointment: NewAppointment): void {
  tx.run(
    tx.qb.insertInto('appointment').values({
      id: appointment.id,
      person_id: appointment.personId,
      doctor_id: appointment.doctorId,
      chair_id: appointment.chairId,
      scheduled_at: appointment.scheduledAt,
      duration_minutes: appointment.durationMinutes,
      type: appointment.type,
      status: 'Scheduled',
      booking_channel: appointment.bookingChannel ?? 'FrontDesk',
      assistant_id: appointment.assistantId,
      notes: appointment.notes,
      followed_up_by: appointment.followedUpBy ?? null,
      created_by: appointment.createdBy,
      created_at: appointment.createdAt,
    }),
  )
}

/** What the booking is for (module 13). */
export function linkAppointment(tx: Tx, appointmentId: string, procedureId: string): void {
  tx.run(tx.qb.insertInto('appointment_procedure').values({ appointment_id: appointmentId, procedure_id: procedureId }))
}

export interface BookedProcedureRow {
  procedure_id: string
  status: string
}

/** The plan item an appointment was booked for, if it was booked from a plan. */
export function procedureOfAppointment(tx: Tx, appointmentId: string): BookedProcedureRow | undefined {
  return tx.get<BookedProcedureRow>(
    tx.qb.selectFrom('appointment_procedure as ap')
      .innerJoin('treatment_procedure as pr', 'pr.id', 'ap.procedure_id')
      .select(['ap.procedure_id as procedure_id', 'pr.status as status'])
      .where('ap.appointment_id', '=', appointmentId),
  )
}

/** A plan item's bookings that have not happened yet and whose patient has not arrived. */
export function upcomingAppointmentsOf(tx: Tx, procedureId: string): AppointmentRow[] {
  return tx.all<AppointmentRow>(
    tx.qb.selectFrom('appointment as a')
      .innerJoin('appointment_procedure as ap', 'ap.appointment_id', 'a.id')
      .leftJoin('visit as v', 'v.appointment_id', 'a.id')
      .select(['a.id as id', 'a.doctor_id as doctor_id', 'a.chair_id as chair_id', 'a.scheduled_at as scheduled_at'])
      .select(['a.duration_minutes as duration_minutes', 'a.status as status'])
      .where('ap.procedure_id', '=', procedureId)
      .where('a.status', 'in', ['Scheduled', 'Confirmed'])
      .where('v.id', 'is', null)
      .orderBy('a.scheduled_at'),
  )
}

/** The shape a day-sheet row comes back as, before the use case names it. */
export interface DaySheetRow {
  id: string
  person_id: string
  person_name: string
  doctor_id: string
  doctor_name: string
  chair_id: string | null
  chair_code: string | null
  assistant_id: string | null
  assistant_name: string | null
  scheduled_at: string
  duration_minutes: number
  type: string
  status: string
  booking_channel: string
  notes: string | null
}

/**
 * One day's appointments, ids **and** labels together.
 *
 * `v_day_sheet` carries no id (`api-plan.md` §3 supersession), so a client
 * cannot click a row from it. This query is the day-sheet read the UI uses:
 * same day/order as the view, plus the ids the view omits. Every status is
 * listed — the desk needs to see the cancelled row to know the chair was
 * released, not wonder where it went.
 */
export function daySheet(tx: Tx, date: string): DaySheetRow[] {
  return tx.all<DaySheetRow>(
    tx.qb
      .selectFrom('appointment as a')
      .innerJoin('app_user as u', 'u.id', 'a.person_id')
      .innerJoin('staff_profile as sd', 'sd.id', 'a.doctor_id')
      .innerJoin('app_user as du', 'du.id', 'sd.user_id')
      .leftJoin('chair as c', 'c.id', 'a.chair_id')
      .leftJoin('staff_profile as sa', 'sa.id', 'a.assistant_id')
      .leftJoin('app_user as au', 'au.id', 'sa.user_id')
      .select([
        'a.id as id',
        'a.person_id as person_id',
        'u.full_name as person_name',
        'a.doctor_id as doctor_id',
        'du.full_name as doctor_name',
        'a.chair_id as chair_id',
        'c.code as chair_code',
        'a.assistant_id as assistant_id',
        'au.full_name as assistant_name',
        'a.scheduled_at as scheduled_at',
        'a.duration_minutes as duration_minutes',
        'a.type as type',
        'a.status as status',
        'a.booking_channel as booking_channel',
        'a.notes as notes',
      ])
      .where(sql<boolean>`date(a.scheduled_at) = ${date}`)
      .orderBy('a.scheduled_at', 'asc')
      .orderBy('c.display_order', 'asc'),
  )
}

export interface ChairOptionRow {
  id: string
  code: string
  status: string
}

export function listChairs(tx: Tx): ChairOptionRow[] {
  return tx.all<ChairOptionRow>(
    tx.qb
      .selectFrom('chair')
      .select(['id', 'code', 'status'])
      .orderBy('display_order', 'asc'),
  )
}

export interface StaffOptionRow {
  id: string
  full_name: string
  employment_status: string
}

/**
 * Staff holding a given portal role (`Doctor`, `Assistant`), with their
 * employment status. Everyone is listed, including OnLeave and Departed:
 * the booking form shows them (labelled by the rule check) rather than the
 * read silently deciding who is bookable — refusal is `book-appointment`'s
 * job, asserted by code (rules 4–5).
 */
export function listStaffByRole(tx: Tx, role: string): StaffOptionRow[] {
  return tx.all<StaffOptionRow>(
    tx.qb
      .selectFrom('staff_profile as sp')
      .innerJoin('app_user as u', 'u.id', 'sp.user_id')
      .select(['sp.id as id', 'u.full_name as full_name', 'sp.employment_status as employment_status'])
      .where('u.role', '=', role)
      .orderBy('u.full_name', 'asc'),
  )
}

/* ---- S3: appointment changes (rules 3, 131, 132, 134) -------------------- */

export interface AppointmentRow {
  id: string
  doctor_id: string
  chair_id: string | null
  scheduled_at: string
  duration_minutes: number
  status: string
}

/**
 * The appointment's visit, while it is still open (rule 133). A visit is open
 * until it is Closed or the patient left without being seen (module 12).
 */
export function openVisitOfAppointment(tx: Tx, appointmentId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb
      .selectFrom('visit')
      .select('id')
      .where('appointment_id', '=', appointmentId)
      .where('status', 'not in', ['Closed', 'LeftWithoutBeingSeen']),
  )
}

export function getAppointment(tx: Tx, id: string): AppointmentRow | undefined {
  return tx.get<AppointmentRow>(
    tx.qb
      .selectFrom('appointment')
      .select(['id', 'doctor_id', 'chair_id', 'scheduled_at', 'duration_minutes', 'status'])
      .where('id', '=', id),
  )
}

/** Occupying rows for a chair/doctor excluding one appointment (the mover itself). */
export function occupyingForChairExcept(tx: Tx, chairId: string, exceptId: string): OccupyingRow[] {
  return tx.all<OccupyingRow>(
    tx.qb.selectFrom('appointment').select(['scheduled_at', 'duration_minutes'])
      .where('chair_id', '=', chairId).where(OCCUPYING).where('id', '!=', exceptId),
  )
}

export function occupyingForDoctorExcept(tx: Tx, doctorId: string, exceptId: string): OccupyingRow[] {
  return tx.all<OccupyingRow>(
    tx.qb.selectFrom('appointment').select(['scheduled_at', 'duration_minutes'])
      .where('doctor_id', '=', doctorId).where(OCCUPYING).where('id', '!=', exceptId),
  )
}

export interface NewAppointmentChange {
  id: string
  appointmentId: string
  changeType: string
  previousScheduledAt: string | null
  newScheduledAt: string | null
  previousChairId: string | null
  newChairId: string | null
  reason: string | null
  chairReleased: number
  capacityChecked: number | null
  capacityCheckedBy: string | null
  changedBy: string
  changedAt: string
  note: string | null
}

export function insertAppointmentChange(tx: Tx, change: NewAppointmentChange): void {
  tx.run(tx.qb.insertInto('appointment_change').values({
    id: change.id, appointment_id: change.appointmentId, change_type: change.changeType,
    previous_scheduled_at: change.previousScheduledAt, new_scheduled_at: change.newScheduledAt,
    previous_chair_id: change.previousChairId, new_chair_id: change.newChairId,
    reason: change.reason, chair_released: change.chairReleased,
    capacity_checked: change.capacityChecked, capacity_checked_by: change.capacityCheckedBy,
    changed_by: change.changedBy, changed_at: change.changedAt, note: change.note,
  }))
}

export interface AppointmentPatch {
  scheduledAt?: string
  chairId?: string | null
  status?: string
}

export function updateAppointment(tx: Tx, id: string, patch: AppointmentPatch): void {
  const values: Record<string, string | null> = {}
  if (patch.scheduledAt !== undefined) values.scheduled_at = patch.scheduledAt
  if (patch.chairId !== undefined) values.chair_id = patch.chairId
  if (patch.status !== undefined) values.status = patch.status
  // A late arrival with no new time changes nothing on the slot; its history
  // row is the whole record. An empty SET would be a SQL syntax error.
  if (Object.keys(values).length === 0) return
  tx.run(tx.qb.updateTable('appointment').set(values).where('id', '=', id))
}

export interface AppointmentChangeRow {
  id: string
  change_type: string
  previous_scheduled_at: string | null
  new_scheduled_at: string | null
  previous_chair_code: string | null
  new_chair_code: string | null
  reason: string | null
  chair_released: number
  capacity_checked: number | null
  capacity_checked_by_name: string | null
  changed_by_name: string
  changed_at: string
  note: string | null
}

/** Change history newest-first. Append-only (rule 134): no update/delete exists for this table. */
export function listAppointmentChanges(tx: Tx, appointmentId: string): AppointmentChangeRow[] {
  return tx.all<AppointmentChangeRow>(
    tx.qb.selectFrom('appointment_change as ac')
      .innerJoin('app_user as u', 'u.id', 'ac.changed_by')
      .leftJoin('chair as pc', 'pc.id', 'ac.previous_chair_id')
      .leftJoin('chair as nc', 'nc.id', 'ac.new_chair_id')
      .leftJoin('app_user as cu', 'cu.id', 'ac.capacity_checked_by')
      .select([
        'ac.id as id', 'ac.change_type as change_type',
        'ac.previous_scheduled_at as previous_scheduled_at', 'ac.new_scheduled_at as new_scheduled_at',
        'pc.code as previous_chair_code', 'nc.code as new_chair_code',
        'ac.reason as reason', 'ac.chair_released as chair_released',
        'ac.capacity_checked as capacity_checked', 'cu.full_name as capacity_checked_by_name',
        'u.full_name as changed_by_name', 'ac.changed_at as changed_at', 'ac.note as note',
      ])
      .where('ac.appointment_id', '=', appointmentId)
      .orderBy('ac.changed_at', 'desc').orderBy('ac.id', 'desc'),
  )
}
