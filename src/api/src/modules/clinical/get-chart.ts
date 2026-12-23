/**
 * The clinical record page's reads: the 52-tooth chart for one patient — its
 * findings, the work planned on each tooth, and every procedure with its
 * sessions — plus the option lists the chart's forms need.
 *
 * Simple projections (`conventions.md` §2). The layer split is
 * `v_tooth_chart`'s, taken from `domain/conditions.ts` so the chart and the
 * view cannot drift. Each finding and session carries its latest clinical
 * trail entry (slice S13), so the page can say who entered it.
 */

import type { Transactor } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { vietnameseName } from '../planning/get-plans.js'
import {
  findingsOf,
  listClinicalStaff,
  listTeeth,
  materialsUsedIn,
  openVisitOf,
  patientOfPerson,
  completedSessionCount,
  proceduresOfPatient,
  procedureTeethOf,
  sessionsFor,
} from './clinical.repository.js'
import { lastEntryByRecord, trailEntries, type LastEntry } from './get-clinical-trail.js'
import {
  CHARTABLE_STATUSES,
  CONDITION_TYPES,
  SEVERITIES,
  isWholeTooth,
  layerOf,
  type ChartLayer,
  type ConditionType,
} from './domain/conditions.js'
import { isOpenProcedure, toothLinkRefusal, toothUnlinkRefusal } from './domain/tooth-links.js'

export interface ChartFinding {
  id: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  layer: ChartLayer
  status: string
  severity: string | null
  note: string | null
  observedByName: string
  observedByRole: string
  observedAt: string
  /** The latest trail entry on this finding; null for history from before the trail. */
  lastEntry: LastEntry | null
}

export interface ChartProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
  surfaces: string | null
  addressesConditionId: string | null
  role: string | null
  service: string
  procedureStatus: string
  /** `v_tooth_chart`'s layer 3: drawn on the chart, never part of the record. */
  planned: boolean
}

export interface ChartSession {
  id: string
  sessionNumber: number
  status: string
  /** `staff_profile.id` of the treating clinician — fixed once the session opens (rule 130). */
  performedBy: string
  performedByName: string
  assistantName: string | null
  visitId: string | null
  completedAt: string | null
  progressNote: string | null
  nextStepNote: string | null
  lastEntry: LastEntry | null
}

export interface ChartProcedure {
  id: string
  planId: string
  planTitle: string
  planStatus: string
  sequence: number
  service: string
  serviceVi: string | null
  material: string | null
  status: string
  plannedSessions: number
  /** A tooth can still be linked to it (`domain/tooth-links.ts`). */
  linkable: boolean
  /** Its links can still be removed: linkable, and work has not started. */
  unlinkable: boolean
  sessions: ChartSession[]
  /** What the work has drawn from stock so far. */
  materials: Array<{ item: string; unit: string; quantity: number }>
}

export interface PatientChart {
  personId: string
  patientId: string
  patientName: string
  openVisit: { id: string; status: string } | null
  findings: ChartFinding[]
  procedureTeeth: ChartProcedureTooth[]
  procedures: ChartProcedure[]
}


export function getPatientChart(tx: Transactor, personId: string): PatientChart | undefined {
  return tx.read((t) => {
    const patient = patientOfPerson(t, personId)
    if (patient === undefined) return undefined

    const procedures = proceduresOfPatient(t, patient.id)
    const sessions = sessionsFor(
      t,
      procedures.map((p) => p.id),
    )
    const materials = materialsUsedIn(t, procedures.map((p) => p.id))
    const lastEntry = lastEntryByRecord(trailEntries(t, patient.id))

    return {
      personId: patient.person_id,
      patientId: patient.id,
      patientName: patient.full_name,
      openVisit: openVisitOf(t, patient.person_id) ?? null,
      findings: findingsOf(t, patient.id).map((row) => ({
        id: row.id,
        toothCode: row.tooth_code,
        surfaces: row.surfaces,
        conditionType: row.condition_type,
        layer: layerOf(row.condition_type as ConditionType),
        status: row.status,
        severity: row.severity,
        note: row.note,
        observedByName: row.observed_by_name,
        observedByRole: row.observed_by_role,
        observedAt: canonicalStamp(row.observed_at),
        lastEntry: lastEntry.get(row.id) ?? null,
      })),
      procedureTeeth: procedureTeethOf(t, patient.id).map((row) => ({
        id: row.id,
        procedureId: row.procedure_id,
        toothCode: row.tooth_code,
        surfaces: row.surfaces,
        addressesConditionId: row.addresses_condition_id,
        role: row.role,
        service: row.service,
        procedureStatus: row.procedure_status,
        planned: isOpenProcedure(row.procedure_status),
      })),
      procedures: procedures.map((row) => ({
        id: row.id,
        planId: row.plan_id,
        planTitle: row.plan_title,
        planStatus: row.plan_status,
        sequence: row.sequence,
        service: row.service,
        serviceVi: vietnameseName(row.service_description),
        material: row.material,
        status: row.status,
        plannedSessions: row.planned_sessions,
        linkable: toothLinkRefusal(row.status, row.plan_status) === null,
        unlinkable: toothUnlinkRefusal(row.status, row.plan_status, completedSessionCount(t, row.id)) === null,
        sessions: sessions
          .filter((s) => s.procedure_id === row.id)
          .map((s) => ({
            id: s.id,
            sessionNumber: s.session_number,
            status: s.status,
            performedBy: s.performed_by,
            performedByName: s.performed_by_name,
            assistantName: s.assistant_name,
            visitId: s.visit_id,
            completedAt: s.completed_at === null ? null : canonicalStamp(s.completed_at),
            progressNote: s.progress_note,
            nextStepNote: s.next_step_note,
            lastEntry: lastEntry.get(s.id) ?? null,
          })),
        materials: materials.filter((m) => m.procedure_id === row.id).map((m) => ({ item: m.item, unit: m.unit, quantity: -Number(m.quantity) })),
      })),
    }
  })
}

export interface ClinicalOptions {
  teeth: Array<{
    code: string
    quadrant: number
    position: number
    dentition: string
    arch: string
    side: string
    toothType: string
    validSurfaces: string
    name: string
    nameVi: string
  }>
  conditionTypes: Array<{ value: string; layer: ChartLayer; wholeTooth: boolean }>
  severities: readonly string[]
  chartableStatuses: readonly string[]
  staff: Array<{ id: string; fullName: string; role: string; employmentStatus: string }>
}

export function getClinicalOptions(tx: Transactor): ClinicalOptions {
  return tx.read((t) => ({
    teeth: listTeeth(t).map((row) => ({
      code: row.code,
      quadrant: row.quadrant,
      position: row.position,
      dentition: row.dentition,
      arch: row.arch,
      side: row.side,
      toothType: row.tooth_type,
      validSurfaces: row.valid_surfaces,
      name: row.name,
      nameVi: row.name_vi,
    })),
    conditionTypes: CONDITION_TYPES.map((value) => ({
      value,
      layer: layerOf(value),
      wholeTooth: isWholeTooth(value),
    })),
    severities: SEVERITIES,
    chartableStatuses: CHARTABLE_STATUSES,
    staff: listClinicalStaff(t).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      role: row.role,
      employmentStatus: row.employment_status,
    })),
  }))
}
