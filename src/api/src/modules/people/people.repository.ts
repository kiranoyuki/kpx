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
