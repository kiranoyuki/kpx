import type { Transactor, Tx } from '@kpx/db'

import { instantOfStored } from '../../shared/time.js'
import { plansForPerson, proceduresOf } from './planning.repository.js'

export interface PatientApproval {
  id: string
  kind: 'SpecialProcedure' | 'Discount'
  title: string
  status: string
  reason: string
  reviewNote: string | null
  reviewedByName: string | null
  reviewedAt: string | null
}

interface ApprovalRow {
  id: string
  title: string
  status: string
  reason: string
  review_note: string | null
  reviewed_by_name: string | null
  reviewed_at: string | null
}

function specialApprovals(tx: Tx, planId: string): PatientApproval[] {
  return tx.all<ApprovalRow>(tx.qb
    .selectFrom('special_procedure_proposal as sp')
    .innerJoin('service_category as sc', 'sc.id', 'sp.service_category_id')
    .leftJoin('app_user as reviewer', 'reviewer.id', 'sp.reviewed_by')
    .select([
      'sp.id as id', 'sc.name as title', 'sp.status as status',
      'sp.clinical_justification as reason', 'sp.review_note as review_note',
      'reviewer.full_name as reviewed_by_name', 'sp.reviewed_at as reviewed_at',
    ])
    .where('sp.treatment_plan_id', '=', planId).orderBy('sp.id'))
    .map((row) => ({ ...toApproval(row), kind: 'SpecialProcedure' as const }))
}

function discountApprovals(tx: Tx, planId: string): PatientApproval[] {
  return tx.all<ApprovalRow>(tx.qb
    .selectFrom('discount_proposal as dp')
    .leftJoin('app_user as reviewer', 'reviewer.id', 'dp.reviewed_by')
    .select([
      'dp.id as id', 'dp.discount_type as title', 'dp.status as status',
      'dp.reason as reason', 'dp.review_note as review_note',
      'reviewer.full_name as reviewed_by_name', 'dp.reviewed_at as reviewed_at',
    ])
    .where('dp.treatment_plan_id', '=', planId).orderBy('dp.id'))
    .map((row) => ({ ...toApproval(row), title: `Discount — ${row.title}`, kind: 'Discount' as const }))
}

function toApproval(row: ApprovalRow): Omit<PatientApproval, 'kind'> {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    reason: row.reason,
    reviewNote: row.review_note,
    reviewedByName: row.reviewed_by_name,
    reviewedAt: row.reviewed_at === null ? null : instantOfStored(row.reviewed_at),
  }
}

/** All plan-related approval states for the signed-in patient, never an id supplied by the client. */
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
    approvals: [...specialApprovals(t, plan.id), ...discountApprovals(t, plan.id)],
  })))
}
