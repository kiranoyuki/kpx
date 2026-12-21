/**
 * The plan page's reads: a patient's plans and one plan with its procedures
 * (`v_plan_detail` plus ids).
 *
 * Simple projections (`conventions.md` §2) — they decide no rule. The one
 * piece of domain they borrow is `nextStatuses`, so the UI offers exactly the
 * transitions rule 10 will accept rather than keeping its own copy.
 */

import type { Transactor } from '@kpx/db'

import { canonicalStamp, nextStatuses, type ProcedureStatus } from './domain/decision-chain.js'
import {
  getPlan,
  listDoctors,
  listMaterials,
  listServices,
  plansForPerson,
  proceduresOf,
  trailOf,
  type PlanRow,
} from './planning.repository.js'

export interface PlanSummary {
  id: string
  patientId: string
  personId: string
  patientName: string
  doctorId: string
  doctorUserId: string
  doctorName: string
  title: string
  status: string
  paymentMode: string
  startDate: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

function toSummary(row: PlanRow): PlanSummary {
  return {
    id: row.id,
    patientId: row.patient_id,
    personId: row.person_id,
    patientName: row.patient_name,
    doctorId: row.doctor_id,
    doctorUserId: row.doctor_user_id,
    doctorName: row.doctor_name,
    title: row.title,
    status: row.status,
    paymentMode: row.payment_mode,
    startDate: row.start_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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
  isSpecial: boolean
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
        isSpecial: row.is_special === 1,
        status: row.status as ProcedureStatus,
        plannedSessions: row.planned_sessions,
        doctorNote: row.doctor_note,
        completedDate: row.completed_date,
        nextStatuses: nextStatuses(row.status as ProcedureStatus),
      })),
    }
  })
}

export interface PlanningOptions {
  services: Array<{
    id: string
    name: string
    requiresMaterialChoice: boolean
    pricingBasis: string
    isSpecial: boolean
  }>
  materials: Array<{ id: string; serviceCategoryId: string; name: string }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string }>
}

/**
 * Every active material is listed, not only the chosen service's: the form
 * filters for convenience, and a mismatch is still the command's to refuse
 * (rule 14).
 */
export function getPlanningOptions(tx: Transactor): PlanningOptions {
  return tx.read((t) => ({
    services: listServices(t).map((row) => ({
      id: row.id,
      name: row.name,
      requiresMaterialChoice: row.requires_material_choice === 1,
      pricingBasis: row.pricing_basis,
      isSpecial: row.is_special === 1,
    })),
    materials: listMaterials(t).map((row) => ({
      id: row.id,
      serviceCategoryId: row.service_category_id,
      name: row.name,
    })),
    doctors: listDoctors(t).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      employmentStatus: row.employment_status,
    })),
  }))
}

export interface TrailEntry {
  id: string
  fromStatus: string | null
  toStatus: string
  decidedBy: string
  decidedByName: string
  /** Canonical UTC instant, whichever spelling the row was stored in. */
  decidedAt: string
  reason: string | null
  riskExplained: boolean | null
  note: string | null
}

/** Oldest first. Sorted on the canonical stamp: the seed and API spell it differently. */
export function getProcedureTrail(tx: Transactor, procedureId: string): TrailEntry[] {
  return tx.read((t) =>
    trailOf(t, procedureId)
      .map((row) => ({
        id: row.id,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        decidedBy: row.decided_by,
        decidedByName: row.decided_by_name,
        decidedAt: canonicalStamp(row.decided_at),
        reason: row.reason,
        riskExplained: row.risk_explained === null ? null : row.risk_explained === 1,
        note: row.note,
      }))
      .sort((a, b) => (a.decidedAt < b.decidedAt ? -1 : a.decidedAt > b.decidedAt ? 1 : 0)),
  )
}
