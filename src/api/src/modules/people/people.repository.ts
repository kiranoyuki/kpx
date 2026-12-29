/**
 * SQL for the people module. Kept in one file so the use cases read as
 * orchestration and a shared query cannot drift between them.
 *
 * Everything here takes a `Tx` rather than the database handle: the caller
 * decides whether it is inside a transaction (`conventions.md` §3).
 */

import { sql, type Tx } from '@kpx/db'

export interface NewAppUser {
  id: string
  fullName: string
  phone: string
  nationalId: string | null
  dateOfBirth: string | null
  status: string
  verifiedAt: string
  verifiedBy: string
  createdAt: string
}

export interface NewPatientProfile {
  id: string
  userId: string
  createdBy: string
  createdAt: string
}

/** The shape a row comes back as, before the use case names its columns. */
export interface PatientRow {
  id: string
  full_name: string
  phone: string
  national_id: string | null
  status: string
  created_at: string
}

export function insertAppUser(tx: Tx, user: NewAppUser): void {
  tx.run(
    tx.qb.insertInto('app_user').values({
      id: user.id,
      full_name: user.fullName,
      phone: user.phone,
      national_id: user.nationalId,
      date_of_birth: user.dateOfBirth,
      status: user.status,
      verified_at: user.verifiedAt,
      verified_by: user.verifiedBy,
      role: 'Patient',
      created_at: user.createdAt,
    }),
  )
}

export function insertPatientProfile(tx: Tx, profile: NewPatientProfile): void {
  tx.run(
    tx.qb.insertInto('patient_profile').values({
      id: profile.id,
      user_id: profile.userId,
      created_by: profile.createdBy,
      created_at: profile.createdAt,
    }),
  )
}

/**
 * Patients matching a name or phone fragment, newest first.
 *
 * Only people with a `patient_profile` count: a Provisional booker has an
 * `app_user` row but no care relationship yet (`0101`), and the reception desk
 * must not mistake one for a registered patient.
 *
 * `%` and `_` are escaped so a receptionist typing one searches for it rather
 * than matching every record.
 */
export function searchPatients(tx: Tx, term: string, limit = 50): PatientRow[] {
  const trimmed = term.trim()
  const pattern = `%${trimmed.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

  let query = tx.qb
    .selectFrom('app_user as u')
    .innerJoin('patient_profile as pp', 'pp.user_id', 'u.id')
    .select([
      'u.id as id',
      'u.full_name as full_name',
      'u.phone as phone',
      'u.national_id as national_id',
      'u.status as status',
      'u.created_at as created_at',
    ])
    .orderBy('u.created_at', 'desc')
    .orderBy('u.full_name', 'asc')
    .limit(limit)

  if (trimmed !== '') {
    query = query.where(
      sql<boolean>`(u.full_name LIKE ${pattern} ESCAPE '\\' OR u.phone LIKE ${pattern} ESCAPE '\\')`,
    )
  }

  return tx.all<PatientRow>(query)
}

// ---- staff ------------------------------------------------------------------

export interface StaffProfileRow {
  id: string
  user_id: string
  role: string
  employment_status: string
  join_date: string
  end_date: string | null
  specialty: string | null
  license_number: string | null
}

export function getStaffProfile(tx: Tx, id: string): StaffProfileRow | undefined {
  return tx.get<StaffProfileRow>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id as id', 's.user_id as user_id', 'u.role as role', 's.employment_status as employment_status', 's.join_date as join_date'])
      .select(['s.end_date as end_date', 's.specialty as specialty', 's.license_number as license_number']).where('s.id', '=', id),
  )
}

/** Whose email this is, staff or patient: `app_user.email` is unique across both. */
export function personWithEmail(tx: Tx, email: string): string | undefined {
  return tx.get<{ id: string }>(tx.qb.selectFrom('app_user').select('id').where('email', '=', email))?.id
}

export function insertStaffUser(tx: Tx, u: { id: string; fullName: string; phone: string; email: string | null; role: string; verifiedBy: string; at: string }): void {
  tx.run(tx.qb.insertInto('app_user').values({
    id: u.id, full_name: u.fullName, phone: u.phone, email: u.email, role: u.role, status: 'Active', verified_at: u.at, verified_by: u.verifiedBy, created_at: u.at,
  }))
}

/** What the job itself says, on `staff_profile`. */
interface Job {
  joinDate: string
  employmentStatus: string
  endDate: string | null
  specialty: string | null
  licenseNumber: string | null
}
const jobColumns = (s: Job) => ({
  join_date: s.joinDate, employment_status: s.employmentStatus, end_date: s.endDate, specialty: s.specialty, license_number: s.licenseNumber,
})

export function insertStaffProfile(tx: Tx, s: Job & { id: string; userId: string }): void {
  tx.run(tx.qb.insertInto('staff_profile').values({ id: s.id, user_id: s.userId, ...jobColumns(s) }))
}

export function updateStaff(tx: Tx, staff: StaffProfileRow, set: Job & { fullName: string; phone: string; email: string | null; role: string }): void {
  tx.run(tx.qb.updateTable('app_user').set({ full_name: set.fullName, phone: set.phone, email: set.email, role: set.role }).where('id', '=', staff.user_id))
  tx.run(tx.qb.updateTable('staff_profile').set(jobColumns(set)).where('id', '=', staff.id))
}

/** `end_date` is there exactly when someone has left (`ck_staff_departed_has_end`). */
export function setEmployment(tx: Tx, id: string, status: string, endDate: string | null): void {
  tx.run(tx.qb.updateTable('staff_profile').set({ employment_status: status, end_date: endDate }).where('id', '=', id))
}

/** Their staff profile, wages and weekly hours cascade with them. */
export function deletePerson(tx: Tx, userId: string): void {
  tx.run(tx.qb.deleteFrom('app_user').where('id', '=', userId))
}

/** The wage from this day on; a second change on the same day replaces the first. */
export function putWage(tx: Tx, w: { id: string; staffId: string; type: string; rateVnd: number; from: string; reason: string | null; setBy: string }): void {
  const set = { wage_type: w.type, rate: w.rateVnd, reason: w.reason, set_by: w.setBy }
  tx.run(
    tx.qb.insertInto('wage_rate').values({ id: w.id, staff_id: w.staffId, effective_from: w.from, ...set })
      .onConflict((oc) => oc.columns(['staff_id', 'effective_from']).doUpdateSet(set)),
  )
}

/** Is a shift recorded on a day that a wage starting on `from` would pay? The next wage after it ends its reach. */
export function shiftsPaidFrom(tx: Tx, staffId: string, from: string): boolean {
  const next = tx.get<{ day: string }>(
    tx.qb.selectFrom('wage_rate').select('effective_from as day').where('staff_id', '=', staffId).where('effective_from', '>', from).orderBy('effective_from').limit(1),
  )?.day
  let shifts = tx.qb.selectFrom('attendance_log').select('id').where('staff_id', '=', staffId).where('date', '>=', from)
  if (next !== undefined) shifts = shifts.where('date', '<', next)
  return tx.get(shifts.limit(1)) !== undefined
}

// ---- weekly hours -----------------------------------------------------------

/** The hours repeated every week, Monday first. One-off days are not among them. */
export function weeklyHours(tx: Tx, staffId: string): Array<{ id: string; weekday: number; from: string; until: string }> {
  return tx.all<{ id: string; weekday: number; from: string; until: string }>(
    tx.qb.selectFrom('doctor_schedule').select(['id', 'day_of_week as weekday', 'start_time as from', 'end_time as until'])
      .where('doctor_id', '=', staffId).where('day_of_week', 'is not', null).where('is_available', '=', 1)
      .orderBy(sql`(day_of_week + 6) % 7`).orderBy('start_time'),
  )
}

export function deleteHours(tx: Tx, id: string): void {
  tx.run(tx.qb.deleteFrom('doctor_schedule').where('id', '=', id))
}

export function insertHours(tx: Tx, h: { id: string; doctorId: string; weekday: number; from: string; until: string }): void {
  tx.run(tx.qb.insertInto('doctor_schedule').values({ id: h.id, doctor_id: h.doctorId, day_of_week: h.weekday, start_time: h.from, end_time: h.until }))
}

// ---- health -----------------------------------------------------------------

export function patientProfileId(tx: Tx, personId: string): string | undefined {
  return tx.get<{ id: string }>(tx.qb.selectFrom('patient_profile').select('id').where('user_id', '=', personId))?.id
}

export function healthOf(
  tx: Tx, patientId: string,
): { id: string; allergies: string | null; current_medications: string | null; medical_conditions: string | null } | undefined {
  return tx.get<{ id: string; allergies: string | null; current_medications: string | null; medical_conditions: string | null }>(
    tx.qb.selectFrom('health_record').select(['id', 'allergies', 'current_medications', 'medical_conditions']).where('patient_id', '=', patientId),
  )
}

export function putHealth(tx: Tx, h: {
  id: string; patientId: string; allergies: string | null; medications: string | null; conditions: string | null; by: string; at: string
}): void {
  const set = { allergies: h.allergies, current_medications: h.medications, medical_conditions: h.conditions, last_updated_by: h.by, last_updated_at: h.at }
  tx.run(tx.qb.insertInto('health_record').values({ id: h.id, patient_id: h.patientId, ...set }).onConflict((oc) => oc.column('patient_id').doUpdateSet(set)))
}
