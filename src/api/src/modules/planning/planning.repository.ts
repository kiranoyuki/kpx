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

export function staffIdOfUser(tx: Tx, userId: string): string | undefined {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('staff_profile').select('id').where('user_id', '=', userId),
  )?.id
}

export interface PlanRow {
  id: string
  patient_id: string
  person_id: string
  patient_name: string
  doctor_id: string
  doctor_user_id: string
  doctor_name: string
  title: string
  status: string
  payment_mode: string
  start_date: string | null
  notes: string | null
  created_at: string
  updated_at: string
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
      'sd.user_id as doctor_user_id',
      'du.full_name as doctor_name',
      'tp.title as title',
      'tp.status as status',
      'tp.payment_mode as payment_mode',
      'tp.start_date as start_date',
      'tp.notes as notes',
      'tp.created_at as created_at',
      'tp.updated_at as updated_at',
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

export function setPlanStatus(tx: Tx, id: string, status: string, isSpecial: boolean, updatedAt: string): void {
  tx.run(
    tx.qb.updateTable('treatment_plan').set({
      status,
      is_special: isSpecial ? 1 : 0,
      updated_at: updatedAt,
    }).where('id', '=', id),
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
  is_special: number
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
        'sc.is_special as is_special',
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

export interface ServiceRow {
  id: string
  name: string
  requires_material_choice: number
  pricing_basis: string
  vat_rate: number
}

export function getService(tx: Tx, id: string): ServiceRow | undefined {
  return tx.get<ServiceRow>(
    tx.qb
      .selectFrom('service_category')
      .select(['id', 'name', 'requires_material_choice', 'pricing_basis', 'vat_rate'])
      .where('id', '=', id),
  )
}

export function getMaterial(
  tx: Tx,
  id: string,
): { id: string; service_category_id: string } | undefined {
  return tx.get<{ id: string; service_category_id: string }>(
    tx.qb.selectFrom('material_option').select(['id', 'service_category_id']).where('id', '=', id),
  )
}

export function nextSequence(tx: Tx, planId: string): number {
  const row = tx.get<{ top: number | null }>(
    tx.qb
      .selectFrom('treatment_procedure')
      .select((eb) => eb.fn.max('sequence').as('top'))
      .where('treatment_plan_id', '=', planId),
  )
  return (row?.top ?? 0) + 1
}

export interface NewProcedure {
  id: string
  planId: string
  serviceCategoryId: string
  materialOptionId: string | null
  sequence: number
  plannedSessions: number
  doctorNote: string | null
}

export function insertProcedure(tx: Tx, procedure: NewProcedure): void {
  tx.run(
    tx.qb.insertInto('treatment_procedure').values({
      id: procedure.id,
      treatment_plan_id: procedure.planId,
      service_category_id: procedure.serviceCategoryId,
      material_option_id: procedure.materialOptionId,
      sequence: procedure.sequence,
      status: 'Proposed',
      planned_sessions: procedure.plannedSessions,
      doctor_note: procedure.doctorNote,
    }),
  )
}

export interface NewDecision {
  id: string
  procedureId: string
  fromStatus: string | null
  toStatus: string
  decidedBy: string
  decidedAt: string
  reason: string | null
  riskExplained: boolean | null
  note: string | null
}

export function insertDecision(tx: Tx, decision: NewDecision): void {
  tx.run(
    tx.qb.insertInto('procedure_decision').values({
      id: decision.id,
      procedure_id: decision.procedureId,
      from_status: decision.fromStatus,
      to_status: decision.toStatus,
      decided_by: decision.decidedBy,
      decided_at: decision.decidedAt,
      reason: decision.reason,
      risk_explained: decision.riskExplained === null ? null : decision.riskExplained ? 1 : 0,
      note: decision.note,
    }),
  )
}

// ---- special-procedure approval ------------------------------------------

export function insertSpecialProposal(tx: Tx, proposal: {
  id: string
  planId: string
  proposedBy: string
  serviceCategoryId: string
  clinicalJustification: string
}): void {
  tx.run(tx.qb.insertInto('special_procedure_proposal').values({
    id: proposal.id,
    treatment_plan_id: proposal.planId,
    proposed_by: proposal.proposedBy,
    service_category_id: proposal.serviceCategoryId,
    clinical_justification: proposal.clinicalJustification,
    status: 'Pending',
  }))
}

export function pendingSpecialProposalsOf(tx: Tx, planId: string): Array<{ id: string }> {
  return tx.all<{ id: string }>(
    tx.qb.selectFrom('special_procedure_proposal').select('id')
      .where('treatment_plan_id', '=', planId).where('status', '=', 'Pending').orderBy('id'),
  )
}

export function reviewPendingSpecialProposals(tx: Tx, review: {
  planId: string
  decision: 'Approved' | 'Rejected'
  reviewedBy: string
  reviewedAt: string
  reviewNote: string | null
}): void {
  tx.run(tx.qb.updateTable('special_procedure_proposal').set({
    status: review.decision,
    reviewed_by: review.reviewedBy,
    reviewed_at: review.reviewedAt,
    review_note: review.reviewNote,
  }).where('treatment_plan_id', '=', review.planId).where('status', '=', 'Pending'))
}

// ---- option lists ---------------------------------------------------------

export interface ServiceOptionRow {
  id: string
  name: string
  requires_material_choice: number
  pricing_basis: string
  is_special: number
}

export function listServices(tx: Tx): ServiceOptionRow[] {
  return tx.all<ServiceOptionRow>(
    tx.qb
      .selectFrom('service_category')
      .select(['id', 'name', 'requires_material_choice', 'pricing_basis', 'is_special'])
      .where('is_active', '=', 1)
      .orderBy('display_order', 'asc'),
  )
}

export function listMaterials(
  tx: Tx,
): Array<{ id: string; service_category_id: string; name: string }> {
  return tx.all<{ id: string; service_category_id: string; name: string }>(
    tx.qb
      .selectFrom('material_option')
      .select(['id', 'service_category_id', 'name'])
      .where('is_active', '=', 1)
      .orderBy('service_category_id')
      .orderBy('display_order'),
  )
}

export function listDoctors(
  tx: Tx,
): Array<{ id: string; full_name: string; employment_status: string }> {
  return tx.all<{ id: string; full_name: string; employment_status: string }>(
    tx.qb
      .selectFrom('staff_profile as sp')
      .innerJoin('app_user as u', 'u.id', 'sp.user_id')
      .select(['sp.id as id', 'u.full_name as full_name', 'sp.employment_status as employment_status'])
      .where('u.role', '=', 'Doctor')
      .orderBy('u.full_name'),
  )
}

export interface ProcedureHeadRow {
  id: string
  status: string
  treatment_plan_id: string
}

export function getProcedure(tx: Tx, id: string): ProcedureHeadRow | undefined {
  return tx.get<ProcedureHeadRow>(
    tx.qb
      .selectFrom('treatment_procedure')
      .select(['id', 'status', 'treatment_plan_id'])
      .where('id', '=', id),
  )
}

/** Every `decided_at` on a procedure. Mixed spellings — see `canonicalStamp`. */
export function decisionStamps(tx: Tx, procedureId: string): string[] {
  return tx
    .all<{ decided_at: string }>(
      tx.qb
        .selectFrom('procedure_decision')
        .select('decided_at')
        .where('procedure_id', '=', procedureId),
    )
    .map((row) => row.decided_at)
}

/** Rule 7's cache write. `completed_date` travels with `Completed` (ck_proc_completed_has_date). */
export function setProcedureStatus(
  tx: Tx,
  id: string,
  status: string,
  completedDate: string | null,
): void {
  tx.run(
    tx.qb
      .updateTable('treatment_procedure')
      .set({ status, completed_date: completedDate })
      .where('id', '=', id),
  )
}

export interface TrailRow {
  id: string
  from_status: string | null
  to_status: string
  decided_by: string
  decided_by_name: string
  decided_at: string
  reason: string | null
  risk_explained: number | null
  note: string | null
}

/** `v_procedure_trail` for one procedure, with ids. Ordered by insertion-safe time. */
export function trailOf(tx: Tx, procedureId: string): TrailRow[] {
  return tx.all<TrailRow>(
    tx.qb
      .selectFrom('procedure_decision as d')
      .innerJoin('app_user as u', 'u.id', 'd.decided_by')
      .select([
        'd.id as id',
        'd.from_status as from_status',
        'd.to_status as to_status',
        'd.decided_by as decided_by',
        'u.full_name as decided_by_name',
        'd.decided_at as decided_at',
        'd.reason as reason',
        'd.risk_explained as risk_explained',
        'd.note as note',
      ])
      .where('d.procedure_id', '=', procedureId),
  )
}

export interface PriceListRow {
  service_category_id: string
  material_option_id: string | null
  unit_price: number
  effective_from: string
}

export function pricesFor(tx: Tx, serviceIds: readonly string[]): PriceListRow[] {
  if (serviceIds.length === 0) return []
  return tx.all<PriceListRow>(
    tx.qb
      .selectFrom('price_list')
      .select(['service_category_id', 'material_option_id', 'unit_price', 'effective_from'])
      .where('service_category_id', 'in', serviceIds),
  )
}

export interface ToothRow {
  procedure_id: string
  tooth_code: string
  surfaces: string | null
}

export function teethFor(tx: Tx, procedureIds: readonly string[]): ToothRow[] {
  if (procedureIds.length === 0) return []
  return tx.all<ToothRow>(
    tx.qb
      .selectFrom('procedure_tooth')
      .select(['procedure_id', 'tooth_code', 'surfaces'])
      .where('procedure_id', 'in', procedureIds),
  )
}
