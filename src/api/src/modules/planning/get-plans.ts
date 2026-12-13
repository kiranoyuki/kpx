/**
 * The plan page's reads: a patient's plans and one plan with its procedures
 * (`v_plan_detail` plus ids).
 *
 * Simple projections (`conventions.md` §2) — they decide no rule. The one
 * piece of domain they borrow is `nextStatuses`, so the UI offers exactly the
 * transitions rule 10 will accept rather than keeping its own copy.
 */

import type { Transactor } from '@kpx/db'

import { nextStatuses, type ProcedureStatus } from './domain/decision-chain.js'
import { getPlan, plansForPerson, proceduresOf, type PlanRow } from './planning.repository.js'

export interface PlanSummary {
  id: string
  patientId: string
  personId: string
  patientName: string
  doctorId: string
  doctorName: string
  title: string
  status: string
  paymentMode: string
  startDate: string | null
  notes: string | null
  createdAt: string
}

function toSummary(row: PlanRow): PlanSummary {
  return {
    id: row.id,
    patientId: row.patient_id,
    personId: row.person_id,
    patientName: row.patient_name,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    title: row.title,
    status: row.status,
    paymentMode: row.payment_mode,
    startDate: row.start_date,
    notes: row.notes,
    createdAt: row.created_at,
  }
}

export function getPatientPlans(tx: Transactor, personId: string): PlanSummary[] {
  return tx.read((t) => plansForPerson(t, personId).map(toSummary))
}

export interface PlanProcedure {
  id: string
  sequence: number
  serviceCategoryId: string
  service: string
  materialOptionId: string | null
  material: string | null
  status: ProcedureStatus
  plannedSessions: number
  doctorNote: string | null
  completedDate: string | null
  /** What rule 10 will accept from here. */
  nextStatuses: readonly ProcedureStatus[]
}

export interface PlanDetail extends PlanSummary {
  procedures: PlanProcedure[]
}

/** Undefined when there is no such plan; the route turns that into a 404. */
export function getPlanDetail(tx: Transactor, planId: string): PlanDetail | undefined {
  return tx.read((t) => {
    const plan = getPlan(t, planId)
    if (plan === undefined) return undefined
    return {
      ...toSummary(plan),
      procedures: proceduresOf(t, planId).map((row) => ({
        id: row.id,
        sequence: row.sequence,
        serviceCategoryId: row.service_category_id,
        service: row.service,
        materialOptionId: row.material_option_id,
        material: row.material,
        status: row.status as ProcedureStatus,
        plannedSessions: row.planned_sessions,
        doctorNote: row.doctor_note,
        completedDate: row.completed_date,
        nextStatuses: nextStatuses(row.status as ProcedureStatus),
      })),
    }
  })
}
