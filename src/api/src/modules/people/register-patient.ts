/**
 * Register a patient at the desk.
 *
 * Phase B0 has no catalogue rules and no cross-entity invariant, but it does
 * have the one atomicity invariant this slice exists to prove: a person and
 * their care relationship are one act. A walk-in who exists in `app_user` with
 * no `patient_profile` is invisible to the patient list and can never be
 * checked in — an orphan, not a half-saved patient.
 *
 * So both inserts happen inside a single `write()`. If the profile insert
 * fails, the user insert is rolled back with it (`conventions.md` §11).
 *
 * No Zod and no Fastify types cross this boundary: the route validates, this
 * takes the already-valid values (`conventions.md` §2).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Ids } from '../../shared/ids.js'
import { insertAppUser, insertPatientProfile } from './people.repository.js'

export interface RegisterPatientInput {
  fullName: string
  phone: string
  /** Vietnamese CCCD. Optional: a walk-in may present only a phone. */
  nationalId?: string | null
  /** `YYYY-MM-DD`, when the patient gave it. */
  dateOfBirth?: string | null
}

export interface RegisterPatientDeps {
  input: RegisterPatientInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** The staff member doing the registering — recorded as verifier and creator. */
  staffId: string
}

export interface RegisteredPatient {
  id: string
  fullName: string
  phone: string
  nationalId: string | null
  status: string
  createdAt: string
}

/**
 * A person registered in person is verified by the staff member in front of
 * them: reception has seen the face and the identifier. That is why the row is
 * `Active` with `verified_by` set rather than the `Provisional` of an online
 * booker who has not arrived (`0101` CHECK constraints enforce the pairing).
 *
 * A duplicate `national_id` is not checked here. The schema's UNIQUE index
 * refuses it, and `shared/errors/translate.ts` turns that refusal into a 409
 * naming `nationalId` — the same single path every other constraint takes.
 */
export function registerPatient({
  input,
  tx,
  clock,
  ids,
  staffId,
}: RegisterPatientDeps): RegisteredPatient {
  const now = clock.now()
  const userId = ids.next()
  const profileId = ids.next()
  const nationalId = input.nationalId ?? null

  return tx.write((t) => {
    insertAppUser(t, {
      id: userId,
      fullName: input.fullName,
      phone: input.phone,
      nationalId,
      dateOfBirth: input.dateOfBirth ?? null,
      status: 'Active',
      verifiedAt: now,
      verifiedBy: staffId,
      createdAt: now,
    })

    insertPatientProfile(t, {
      id: profileId,
      userId,
      createdBy: staffId,
      createdAt: now,
    })

    return {
      id: userId,
      fullName: input.fullName,
      phone: input.phone,
      nationalId,
      status: 'Active',
      createdAt: now,
    }
  })
}
