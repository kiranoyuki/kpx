import type { Transactor, Tx } from '@kpx/db'

import { instantOfStored } from '../../shared/time.js'
import { plansForPerson, proceduresOf } from './planning.repository.js'

/** A discount on the plan. The clinic decides on these; everything else on a plan is the patient's own decision. */
export interface PatientDiscount {
  id: string
  title: string
  status: string
  reason: string
  reviewNote: string | null
  reviewedByName: string | null
  reviewedAt: string | null
}

/** Why the doctor recommends each special service still in the plan, each reason once. Information, not an approval. */
function specialServices(tx: Tx, planId: string): Array<{ service: string; reason: string }> {
  return tx.all<{ service: string; reason: string }>(tx.qb
    .selectFrom('special_procedure_proposal as sp')
    .innerJoin('service_category as sc', 'sc.id', 'sp.service_category_id')
    .select(['sc.name as service', 'sp.clinical_justification as reason']).distinct()
    .where('sp.treatment_plan_id', '=', planId).where('sp.status', '!=', 'Rejected')
    .where('sp.service_category_id', 'in', tx.qb.selectFrom('treatment_procedure').select('service_category_id')
      .where('treatment_plan_id', '=', planId).where('status', 'not in', ['Declined', 'Skipped']))
    .orderBy('service').orderBy('reason'))
}

function discounts(tx: Tx, planId: string): PatientDiscount[] {
  return tx.all<PatientDiscount>(tx.qb
    .selectFrom('discount_proposal as dp')
    .leftJoin('app_user as reviewer', 'reviewer.id', 'dp.reviewed_by')
    .select([
      'dp.id as id', 'dp.discount_type as title', 'dp.status as status',
      'dp.reason as reason', 'dp.review_note as reviewNote',
      'reviewer.full_name as reviewedByName', 'dp.reviewed_at as reviewedAt',
    ])
    .where('dp.treatment_plan_id', '=', planId).orderBy('dp.id'))
    .map((row) => ({ ...row, reviewedAt: row.reviewedAt === null ? null : instantOfStored(row.reviewedAt) }))
}

/** The signed-in patient's plans, never an id supplied by the client. */
export function getPatientPortalPlans(tx: Transactor, personId: string) {
  return tx.read((t) => plansForPerson(t, personId).map((plan) => ({
    id: plan.id,
    title: plan.title,
    status: plan.status,
    doctorName: plan.doctor_name,
    paymentMode: plan.payment_mode,
    updatedAt: instantOfStored(plan.updated_at),
    procedures: proceduresOf(t, plan.id).map((procedure) => ({
      id: procedure.id,
      sequence: procedure.sequence,
      service: procedure.service,
      material: procedure.material,
      status: procedure.status,
    })),
    specialServices: specialServices(t, plan.id),
    discounts: discounts(t, plan.id),
  })))
}
