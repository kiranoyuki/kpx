/**
 * SQL for the treatment-planning module (module 4). One file so the use cases
 * read as orchestration and a shared query cannot drift between them.
 *
 * Everything takes a `Tx`: the caller decides whether it is inside a
 * transaction (`conventions.md` §3). Nothing here decides a rule.
 */

import type { Tx } from '@kpx/db'

// ---- reads a command checks against ----------------------------------------

export function patientProfileOf(tx: Tx, personId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('patient_profile').select('id').where('user_id', '=', personId),
  )
}

export function staffExists(tx: Tx, id: string): boolean {
  return (
    tx.get<{ id: string }>(tx.qb.selectFrom('staff_profile').select('id').where('id', '=', id)) !==
    undefined
  )
}

export interface PlanRow {
  id: string
  patient_id: string
  person_id: string
  patient_name: string
  doctor_id: string
  doctor_name: string
  title: string
  status: string
  payment_mode: string
  start_date: string | null
  notes: string | null
  created_at: string
}

function planQuery(tx: Tx) {
  return tx.qb
    .selectFrom('treatment_plan as tp')
    .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
    .innerJoin('app_user as pu', 'pu.id', 'pp.user_id')
    .innerJoin('staff_profile as sd', 'sd.id', 'tp.doctor_id')
    .innerJoin('app_user as du', 'du.id', 'sd.user_id')
    .select([
      'tp.id as id',
      'tp.patient_id as patient_id',
      'pp.user_id as person_id',
      'pu.full_name as patient_name',
      'tp.doctor_id as doctor_id',
      'du.full_name as doctor_name',
      'tp.title as title',
      'tp.status as status',
      'tp.payment_mode as payment_mode',
      'tp.start_date as start_date',
      'tp.notes as notes',
      'tp.created_at as created_at',
    ])
}

export function getPlan(tx: Tx, planId: string): PlanRow | undefined {
  return tx.get<PlanRow>(planQuery(tx).where('tp.id', '=', planId))
}

export function plansForPerson(tx: Tx, personId: string): PlanRow[] {
  return tx.all<PlanRow>(
    planQuery(tx).where('pp.user_id', '=', personId).orderBy('tp.created_at', 'desc'),
  )
}
// ---- writes ---------------------------------------------------------------

export interface NewPlan {
  id: string
  patientId: string
  doctorId: string
  title: string
  paymentMode: string
  startDate: string | null
  notes: string | null
  createdAt: string
}

export function insertPlan(tx: Tx, plan: NewPlan): void {
  tx.run(
    tx.qb.insertInto('treatment_plan').values({
      id: plan.id,
      patient_id: plan.patientId,
      doctor_id: plan.doctorId,
      title: plan.title,
      status: 'Draft',
      payment_mode: plan.paymentMode,
      start_date: plan.startDate,
      notes: plan.notes,
      created_at: plan.createdAt,
      updated_at: plan.createdAt,
    }),
  )
}
// ---- projections ----------------------------------------------------------

export interface ProcedureRow {
  id: string
  sequence: number
  service_category_id: string
  service: string
  pricing_basis: string
  vat_rate: number
  material_option_id: string | null
  material: string | null
  status: string
  planned_sessions: number
  doctor_note: string | null
  completed_date: string | null
}

/** `v_plan_detail`'s rows for one plan, plus the ids the view leaves out. */
export function proceduresOf(tx: Tx, planId: string): ProcedureRow[] {
  return tx.all<ProcedureRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
      .select([
        'pr.id as id',
        'pr.sequence as sequence',
        'pr.service_category_id as service_category_id',
        'sc.name as service',
        'sc.pricing_basis as pricing_basis',
        'sc.vat_rate as vat_rate',
        'pr.material_option_id as material_option_id',
        'mo.name as material',
        'pr.status as status',
        'pr.planned_sessions as planned_sessions',
        'pr.doctor_note as doctor_note',
        'pr.completed_date as completed_date',
      ])
      .where('pr.treatment_plan_id', '=', planId)
      .orderBy('pr.sequence', 'asc'),
  )
}
