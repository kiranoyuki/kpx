/**
 * Whose is it? The one ownership predicate (`conventions.md` §15): the person
 * (`app_user.id`) an appointment, invoice, treatment plan or procedure
 * belongs to. Rules 75–78 ask it before a notification about one of these
 * reaches a patient (slice S16); the patient portal's reads will ask the same
 * function, not a second copy of it.
 */

import type { Tx } from '@kpx/db'

export type OwnedEntity = 'Appointment' | 'Invoice' | 'TreatmentPlan' | 'TreatmentProcedure'

export const OWNED_ENTITIES: readonly OwnedEntity[] = ['Appointment', 'Invoice', 'TreatmentPlan', 'TreatmentProcedure']

/** Undefined when the row does not exist. */
export function ownerOf(tx: Tx, type: OwnedEntity, id: string): string | undefined {
  const q = tx.qb
  const row = (() => {
    switch (type) {
      case 'Appointment':
        return tx.get<{ owner: string }>(q.selectFrom('appointment').select('person_id as owner').where('id', '=', id))
      case 'Invoice':
        return tx.get<{ owner: string }>(
          q.selectFrom('invoice as i').innerJoin('patient_profile as pp', 'pp.id', 'i.patient_id').select('pp.user_id as owner').where('i.id', '=', id),
        )
      case 'TreatmentPlan':
        return tx.get<{ owner: string }>(
          q.selectFrom('treatment_plan as tp').innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id').select('pp.user_id as owner').where('tp.id', '=', id),
        )
      case 'TreatmentProcedure':
        return tx.get<{ owner: string }>(
          q
            .selectFrom('treatment_procedure as pr')
            .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
            .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
            .select('pp.user_id as owner')
            .where('pr.id', '=', id),
        )
    }
  })()
  return row?.owner
}
