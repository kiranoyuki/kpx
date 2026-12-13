/**
 * Open a treatment plan for a patient, owned by a lead doctor.
 *
 * A plan starts `Draft`: it is a clinical container that procedures are
 * proposed into. It carries no catalogue rule — the only refusals are missing
 * references, named by field. One insert, so no rollback test (§11).
 *
 * The client speaks in people (`app_user.id`, what the patient list returns);
 * the plan row holds the `patient_profile` id, resolved here.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { PaymentMode } from './domain/quote.js'
import { insertPlan, patientProfileOf, staffExists } from './planning.repository.js'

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

export function createPlan({ input, tx, clock, ids }: CreatePlanDeps): CreatedPlan {
  return tx.write((t) => {
    const patient = patientProfileOf(t, input.personId)
    if (patient === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'personId')
    if (!staffExists(t, input.doctorId)) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'doctorId')
    }

    const id = ids.next()
    const createdAt = clock.now()
    insertPlan(t, {
      id,
      patientId: patient.id,
      doctorId: input.doctorId,
      title: input.title,
      paymentMode: input.paymentMode,
      startDate: input.startDate,
      notes: input.notes,
      createdAt,
    })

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
  })
}
