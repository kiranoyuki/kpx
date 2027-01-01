/**
 * The clinical record page's reads: the 52-tooth chart for one patient, from the
 * record in use or an older one — its findings, the work planned on each tooth,
 * and every procedure with its sessions — plus the option lists the chart's forms
 * need. The procedures are the patient's, whichever record their plan was made
 * in, because the sessions done are read here too; `onRecord` tells them apart.
 *
 * Simple projections (`conventions.md` §2). What a condition means for the
 * tooth is `condition_type`'s layer, as in `v_tooth_chart`. Each finding and session carries its latest clinical
 * trail entry (slice S13), so the page can say who entered it.
 */

import type { Transactor } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { vietnameseName } from '../services/domain/names.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import {
  clinicalRecordsOf,
  findingOnRecord,
  findingsOf,
  listClinicalStaff,
  listConditionTypes,
  listTeeth,
  materialsUsedIn,
  openVisitOf,
  patientOfPerson,
  completedSessionCount,
  proceduresOfPatient,
  procedureTeethOf,
  sessionsFor,
  timesHere,
  type FindingRow,
} from './clinical.repository.js'
import { lastEntryByRecord, trailEntries, type LastEntry } from './get-clinical-trail.js'
import { CHARTABLE_STATUSES, isCurrentFinding, type Layer } from './domain/conditions.js'
import { timeAway, type TimeAway } from './domain/time-away.js'
import { isOpenProcedure, toothLinkRefusal, toothUnlinkRefusal } from './domain/tooth-links.js'

/** One "Hồ sơ lâm sàng" of the patient. */
export interface ChartRecord {
  id: string
  /** 1 for the first. */
  number: number
  openedAt: string
  openedByName: string
  openedByRole: string
  /** The last one opened. The others are only read. */
  inUse: boolean
}

export interface ChartFinding {
  id: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  conditionName: string
  layer: Layer
  status: string
  /** S1 to S4, on decay. */
  decayLevel: number | null
  /** The clinic's Phân loại, 0 to 4. */
  grade: number | null
  /** What an entry from before Phân loại (2026-12-26) said instead. */
  severity: string | null
  note: string | null
  observedById: string
  observedByName: string
  observedByRole: string
  observedAt: string
  /** The entry this one took the place of; that one is Replaced. */
  replacesId: string | null
  /** The latest trail entry on this finding; null for history from before the trail. */
  lastEntry: LastEntry | null
}

export interface ChartProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
  surfaces: string | null
  /** The findings the doctor chose it for; none when it is for none in particular. */
  addressesConditionIds: string[]
  /** Still to be done: the findings it was chosen for, as they are on the record in use. Finishing it, the doctor says which are over. */
  treatsIds: string[]
  /** Done, the tooth is gone, and everything on it with it. */
  takesTooth: boolean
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
  /** Of a plan made in the record shown, or what it left on the tooth is drawn there. */
  onRecord: boolean
  planTitle: string
  planStatus: string
  sequence: number
  service: string
  serviceVi: string | null
  material: string | null
  /** The jaw or sextant it is done on, and how many when it is counted in pieces. */
  area: string | null
  quantity: number
  toothScope: string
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
  /** The record shown; null before the patient has one. */
  record: ChartRecord | null
  /** All of theirs, the one in use first. */
  records: ChartRecord[]
  /** A year or more away since the last exam, on the record in use: the teeth may have changed. */
  away: TimeAway | null
  findings: ChartFinding[]
  procedureTeeth: ChartProcedureTooth[]
  procedures: ChartProcedure[]
}

/** `recordId`: the record to look at; the one in use when it is not said. Undefined for no such patient, or no such record of theirs. */
export function getPatientChart(tx: Transactor, personId: string, recordId?: string): PatientChart | undefined {
  return tx.read((t) => {
    const patient = patientOfPerson(t, personId)
    if (patient === undefined) return undefined
    const records = clinicalRecordsOf(t, patient.id).map((row, i): ChartRecord => ({
      id: row.id, number: row.number, openedAt: canonicalStamp(row.opened_at), openedByName: row.opened_by_name, openedByRole: row.opened_by_role, inUse: i === 0,
    }))
    const record = recordId === undefined ? records[0] : records.find((r) => r.id === recordId)
    if (record === undefined && recordId !== undefined) return undefined
    const findings = record === undefined ? [] : findingsOf(t, record.id)
    const drawnBy = new Set(findings.map((f) => f.observed_during_procedure_id))

    const procedures = proceduresOfPatient(t, patient.id)
    const ahead = new Set(procedures.filter((p) => toothLinkRefusal(p.status, p.plan_status) === null).map((p) => p.id))
    const takesTooth = new Set(procedures.filter((p) => p.leaves_layer === 'Gone').map((p) => p.id))
    const inUse = records[0]
    const open = new Set((inUse === undefined ? [] : inUse === record ? findings : findingsOf(t, inUse.id)).filter((f) => isCurrentFinding(f.status) && f.layer !== 'Fixed').map((f) => f.id))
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
      record: record ?? null,
      records,
      away: record?.inUse === true ? awaySince(record, findings, timesHere(t, personId)) : null,
      findings: findings.map((row) => ({
        id: row.id,
        toothCode: row.tooth_code,
        surfaces: row.surfaces,
        conditionType: row.condition_type,
        conditionName: row.condition_name,
        layer: row.layer,
        status: row.status,
        decayLevel: row.decay_level,
        grade: row.grade,
        severity: row.severity,
        note: row.note,
        observedById: row.observed_by,
        observedByName: row.observed_by_name,
        observedByRole: row.observed_by_role,
        observedAt: canonicalStamp(row.observed_at),
        replacesId: row.replaces_id,
        lastEntry: lastEntry.get(row.id) ?? null,
      })),
      procedureTeeth: procedureTeethOf(t, patient.id).map((row) => ({
        id: row.id,
        procedureId: row.procedure_id,
        toothCode: row.tooth_code,
        surfaces: row.surfaces,
        addressesConditionIds: row.condition_ids,
        treatsIds: inUse !== undefined && ahead.has(row.procedure_id) ? [...new Set(row.condition_ids.map((id) => findingOnRecord(t, inUse.id, id)))].filter((id) => open.has(id)) : [],
        takesTooth: takesTooth.has(row.procedure_id),
        role: row.role,
        service: row.service,
        procedureStatus: row.procedure_status,
        planned: isOpenProcedure(row.procedure_status),
      })),
      procedures: procedures.map((row) => ({
        id: row.id,
        planId: row.plan_id,
        onRecord: row.clinical_record_id === record?.id || drawnBy.has(row.id),
        planTitle: row.plan_title,
        planStatus: row.plan_status,
        sequence: row.sequence,
        service: row.service,
        serviceVi: vietnameseName(row.service_description),
        material: row.material,
        area: row.area,
        quantity: row.quantity,
        toothScope: row.tooth_scope,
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

/** The last exam is the day the record was opened, or a finding was last written on it by hand. */
function awaySince(record: ChartRecord, findings: readonly FindingRow[], here: readonly string[]): TimeAway | null {
  const day = (at: string) => clinicDateOf(instantOfStored(at))
  const exams = findings.filter((f) => f.observed_during_procedure_id === null).map((f) => day(f.observed_at))
  return timeAway([day(record.openedAt), ...exams].reduce((a, b) => (a > b ? a : b)), here.map(day))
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
  conditionTypes: Array<{
    value: string
    name: string
    /** The letters on the chart; null where an arrow says it. */
    badge: string | null
    group: string
    layer: Layer
    bySurface: boolean
    drawing: string | null
    searchWords: string | null
    /** False: shown where it was recorded, no longer offered. */
    offered: boolean
  }>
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
    conditionTypes: listConditionTypes(t).map((row) => ({
      value: row.code,
      name: row.name_vi,
      badge: row.badge,
      group: row.chart_group,
      layer: row.layer,
      bySurface: row.by_surface === 1,
      drawing: row.drawing,
      searchWords: row.search_words,
      offered: row.is_active === 1,
    })),
    chartableStatuses: CHARTABLE_STATUSES,
    staff: listClinicalStaff(t).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      role: row.role,
      employmentStatus: row.employment_status,
    })),
  }))
}
