/**
 * Open a treatment plan for a patient, owned by a lead doctor.
 *
 * It belongs to the patient's clinical record in use, for good, also once a later
 * record is opened. A patient without one gets their first, with nothing on it.
 *
 * A plan starts `Draft`: it is a clinical container that procedures are
 * proposed into. It carries no catalogue rule — the only refusals are missing
 * references, named by field. The record it opened, the plan and the first row of
 * its history (`plan_decision`, nothing → Draft) share one `write()`.
 *
 * The client speaks in people (`app_user.id`, what the patient list returns);
 * the plan row holds the `patient_profile` id, resolved here.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { recordInUseOrFirst } from '../clinical/record-in-use.js'
import type { PaymentMode } from './domain/quote.js'
import { insertPlan, insertPlanDecision, patientProfileOf, staffExists } from './planning.repository.js'

export interface CreatePlanInput {
  personId: string
  doctorId: string
  title: string
  paymentMode: PaymentMode
  /** Clinic-local `YYYY-MM-DD`, as written. */
  startDate: string | null
  notes: string | null
}

export interface CreatePlanDeps {
  input: CreatePlanInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** Whose plan it is on the record: the doctor, usually. */
  actingUserId: string
}

export interface CreatedPlan {
  id: string
  patientId: string
  personId: string
  doctorId: string
  title: string
  status: 'Draft'
  paymentMode: PaymentMode
  startDate: string | null
  notes: string | null
  createdAt: string
}

export function createPlan({ input, tx, clock, ids, actingUserId }: CreatePlanDeps): CreatedPlan {
  return tx.write((t) => createWithin(t, { input, createdAt: clock.now(), ids, actingUserId }))
}

/** One plan, inside the caller's write. */
export function createWithin(t: Tx, { input, createdAt, ids, actingUserId }: { input: CreatePlanInput; createdAt: Instant; ids: Ids; actingUserId: string }): CreatedPlan {
  const patient = patientProfileOf(t, input.personId)
  if (patient === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'personId')
  if (!staffExists(t, input.doctorId)) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'doctorId')
  }

  const clinicalRecordId = recordInUseOrFirst(t, { patientId: patient.id, actingUserId, at: createdAt, ids })
  const id = ids.next()
  insertPlan(t, {
    id,
    patientId: patient.id,
    clinicalRecordId,
    doctorId: input.doctorId,
    title: input.title,
    paymentMode: input.paymentMode,
    startDate: input.startDate,
    notes: input.notes,
    createdAt,
  })
  insertPlanDecision(t, { id: ids.next(), planId: id, fromStatus: null, toStatus: 'Draft', decidedBy: actingUserId, decidedAt: createdAt, reason: null })

  return {
    id,
    patientId: patient.id,
    personId: input.personId,
    doctorId: input.doctorId,
    title: input.title,
    status: 'Draft',
    paymentMode: input.paymentMode,
    startDate: input.startDate,
    notes: input.notes,
    createdAt,
  }
}
