/** SQL for the plan reads that look past planning's own tables: sessions, bookings, history, health. */

import { sql, type Tx } from '@kpx/db'

export interface PlanItemRow {
  id: string
  plan_id: string
  sequence: number
  service_category_id: string
  service: string
  service_description: string | null
  pricing_basis: string
  is_special: number
  material_option_id: string | null
  material: string | null
  status: string
  planned_sessions: number
  unit_price: number | null
  remedy_for_failure_id: string | null
  doctor_note: string | null
  completed_date: string | null
  service_code: string | null
  tooth_scope: string
  area: string | null
  quantity: number
  sessions_done: number
}

/** Every item of these plans, in plan order, with how many sessions are finished. */
export function itemsOfPlans(tx: Tx, planIds: readonly string[]): PlanItemRow[] {
  if (planIds.length === 0) return []
  return tx.all<PlanItemRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
      .select(['pr.id as id', 'pr.treatment_plan_id as plan_id', 'pr.sequence as sequence', 'pr.service_category_id as service_category_id'])
      .select(['sc.name as service', 'sc.description as service_description', 'sc.pricing_basis as pricing_basis', 'sc.is_special as is_special'])
      .select(['pr.material_option_id as material_option_id', 'mo.name as material', 'pr.status as status', 'pr.planned_sessions as planned_sessions'])
      .select(['pr.unit_price as unit_price', 'pr.remedy_for_failure_id as remedy_for_failure_id', 'pr.doctor_note as doctor_note', 'pr.completed_date as completed_date'])
      .select(['sc.code as service_code', 'sc.tooth_scope as tooth_scope', 'pr.area as area', 'pr.quantity as quantity'])
      .select((eb) =>
        eb.selectFrom('procedure_session as s').select((e) => e.fn.countAll<number>().as('n'))
          .whereRef('s.procedure_id', '=', 'pr.id').where('s.status', '=', 'Completed').as('sessions_done'))
      .$narrowType<{ sessions_done: number }>()
      .where('pr.treatment_plan_id', 'in', [...planIds])
      .orderBy('pr.treatment_plan_id').orderBy('pr.sequence'),
  )
}

export interface PlanServiceRow {
  plan_id: string
  service: string
  service_description: string | null
  status: string
}

/** Every plan's services by name, in plan order: what the plan list is searched by. */
export function servicesOfAllPlans(tx: Tx): PlanServiceRow[] {
  return tx.all<PlanServiceRow>(
    tx.qb.selectFrom('treatment_procedure as pr').innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select(['pr.treatment_plan_id as plan_id', 'sc.name as service', 'sc.description as service_description', 'pr.status as status'])
      .orderBy('pr.sequence'),
  )
}

export interface NextVisitRow {
  procedure_id: string
  id: string
  scheduled_at: string
  duration_minutes: number
  chair_id: string | null
  chair: string | null
  doctor_id: string
  doctor: string
}

/** Bookings still ahead for these items, soonest first: not cancelled, and nobody has arrived for them. */
export function nextVisitsOf(tx: Tx, procedureIds: readonly string[], today: string): NextVisitRow[] {
  if (procedureIds.length === 0) return []
  return tx.all<NextVisitRow>(
    tx.qb
      .selectFrom('appointment_procedure as ap')
      .innerJoin('appointment as a', 'a.id', 'ap.appointment_id')
      .innerJoin('staff_profile as sd', 'sd.id', 'a.doctor_id')
      .innerJoin('app_user as du', 'du.id', 'sd.user_id')
      .leftJoin('chair as c', 'c.id', 'a.chair_id')
      .leftJoin('visit as v', 'v.appointment_id', 'a.id')
      .select(['ap.procedure_id as procedure_id', 'a.id as id', 'a.scheduled_at as scheduled_at', 'a.duration_minutes as duration_minutes'])
      .select(['a.chair_id as chair_id', 'c.code as chair', 'a.doctor_id as doctor_id', 'du.full_name as doctor'])
      .where('ap.procedure_id', 'in', [...procedureIds])
      .where('a.status', 'in', ['Scheduled', 'Confirmed'])
      .where('v.id', 'is', null)
      .where(sql<boolean>`date(a.scheduled_at) >= ${today}`)
      .orderBy('a.scheduled_at'),
  )
}

/** The VAT that invoices from before 2026-12-28 put on top of what these items cost, less what was credited. */
export function vatAddedOn(tx: Tx, procedureIds: readonly string[]): Map<string, number> {
  if (procedureIds.length === 0) return new Map()
  const rows = tx.all<{ procedure_id: string; vat: number }>(
    tx.qb
      .selectFrom('invoice_line as l')
      .innerJoin('invoice as i', 'i.id', 'l.invoice_id')
      .leftJoin('procedure_session as s', 's.id', 'l.session_id')
      .select((eb) => [eb.fn.coalesce('l.procedure_id', 's.procedure_id').as('procedure_id'), eb.fn.sum<number>('l.vat_amount').as('vat')])
      .where('l.vat_included', '=', 0)
      .where('i.status', '<>', 'Voided')
      .where((eb) => eb.or([eb('l.procedure_id', 'in', [...procedureIds]), eb('s.procedure_id', 'in', [...procedureIds])]))
      .groupBy((eb) => eb.fn.coalesce('l.procedure_id', 's.procedure_id')),
  )
  return new Map(rows.map((r) => [r.procedure_id, r.vat]))
}

export interface OpenSessionRow {
  procedure_id: string
  id: string
  performed_by: string
  assistant_id: string | null
}

export function openSessionsOf(tx: Tx, procedureIds: readonly string[]): OpenSessionRow[] {
  if (procedureIds.length === 0) return []
  return tx.all<OpenSessionRow>(
    tx.qb.selectFrom('procedure_session').select(['procedure_id', 'id', 'performed_by', 'assistant_id'])
      .where('procedure_id', 'in', [...procedureIds]).where('status', '=', 'Scheduled'),
  )
}

export interface PlanStepRow {
  to_status: string
  decided_at: string
  reason: string | null
}

/** The plan's own history, oldest first. */
export function planSteps(tx: Tx, planId: string): PlanStepRow[] {
  return tx.all<PlanStepRow>(
    tx.qb.selectFrom('plan_decision').select(['to_status', 'decided_at', 'reason'])
      .where('treatment_plan_id', '=', planId).orderBy(sql`datetime(decided_at)`).orderBy(sql`rowid`),
  )
}

export function allergiesOf(tx: Tx, patientId: string): string | null {
  return tx.get<{ allergies: string | null }>(
    tx.qb.selectFrom('health_record').select('allergies').where('patient_id', '=', patientId),
  )?.allergies ?? null
}
