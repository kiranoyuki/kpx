/**
 * Clinical-record API shapes and calls (slice S5). Types mirror the API's
 * DTOs; the API owns every rule, so nothing here decides one.
 */

import { apiFetch, jsonBody } from '../../shared/api/client'
import type { Role } from '../../shared/desk/api'

export interface ChartTooth {
  code: string
  quadrant: number
  position: number
  dentition: 'Permanent' | 'Primary'
  arch: 'Upper' | 'Lower'
  side: 'Right' | 'Left'
  toothType: string
  validSurfaces: 'MIDBL' | 'MODBL'
  name: string
  nameVi: string
}

/** To treat · to watch · already restored · noted, nothing to do · no tooth there. */
export type Layer = 'Care' | 'Watch' | 'Fixed' | 'Note' | 'Gone'

export interface ConditionType {
  value: string
  /** The clinic's name for it, in Vietnamese whichever language is on. */
  name: string
  /** The letters on the chart; null where an arrow says it. */
  badge: string | null
  group: 'Tooth' | 'Surface' | 'Other'
  layer: Layer
  /** Recorded on surfaces, not on the tooth as a whole. */
  bySurface: boolean
  drawing: string | null
  searchWords: string | null
  /** False: shown where it was recorded, no longer offered. */
  offered: boolean
}

export interface ClinicalOptions {
  teeth: ChartTooth[]
  conditionTypes: ConditionType[]
  chartableStatuses: string[]
  staff: Array<{ id: string; fullName: string; role: 'Doctor' | 'Assistant'; employmentStatus: string }>
}

/** The latest clinical-trail entry on a record (slice S13): who last typed into it. */
export interface LastEntry {
  name: string
  role: string
  action: 'Created' | 'Updated' | 'EnteredInError' | 'Corrected'
  at: string
}

export interface ClinicalTrailEntry {
  id: string
  entityType: 'HealthRecord' | 'ToothCondition' | 'ProcedureSession' | 'PatientMedia'
  entityId: string
  action: LastEntry['action']
  recordedBy: { id: string; name: string; role: string }
  recordedAt: string
  summary: string
  beforeSummary: string | null
  afterSummary: string | null
  reason: string | null
}

export interface ClinicalTrail {
  personId: string
  patientName: string
  entries: ClinicalTrailEntry[]
}

export interface ChartFinding {
  id: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  conditionName: string
  layer: Layer
  /** Replaced: a later line took its place, and it is kept as it was. */
  status: 'Active' | 'Monitoring' | 'Resolved' | 'EnteredInError' | 'Replaced'
  /** S1 to S4, on decay. */
  decayLevel: number | null
  /** Phân loại, 0 to 4. */
  grade: number | null
  /** What an entry from before Phân loại said instead. */
  severity: string | null
  note: string | null
  observedById: string
  observedByName: string
  observedByRole: Role
  observedAt: string
  /** The entry this one took the place of. */
  replacesId: string | null
  lastEntry: LastEntry | null
}

export interface ChartProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
  surfaces: string | null
  /** What the doctor chose it for, on this tooth; none when it is for none in particular. */
  addressesConditionIds: string[]
  /** Those of them that are open now, while it is still to be done: finishing it, the doctor says which are over. */
  treatsIds: string[]
  /** Done, the tooth is gone, and everything on it with it. */
  takesTooth: boolean
  role: string | null
  service: string
  procedureStatus: string
  planned: boolean
}

export interface ChartSession {
  id: string
  sessionNumber: number
  status: 'Scheduled' | 'Completed' | 'Cancelled'
  /** `staff_profile.id` of the treating clinician — never changed by whoever types. */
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
  area: string | null
  quantity: number
  toothScope: string
  status: string
  plannedSessions: number
  /** A tooth can still be linked: planned work on an open plan. */
  linkable: boolean
  /** Its links can still be removed: linkable, and work has not started. */
  unlinkable: boolean
  sessions: ChartSession[]
  /** What the work has drawn from stock so far. */
  materials: Array<{ item: string; unit: string; quantity: number }>
}

/** One "Hồ sơ lâm sàng" of the patient. */
export interface ChartRecord {
  id: string
  /** 1 for the first. */
  number: number
  openedAt: string
  openedByName: string
  openedByRole: Role
  /** The last one opened. The others are only read. */
  inUse: boolean
}

export interface PatientChart {
  personId: string
  patientId: string
  patientName: string
  openVisit: { id: string; status: string } | null
  /** The record shown; null before the patient has one. */
  record: ChartRecord | null
  /** The one in use first. */
  records: ChartRecord[]
  /** Back after a year or more, on the record in use, until the next exam. */
  away: { years: number; lastHere: string } | null
  findings: ChartFinding[]
  procedureTeeth: ChartProcedureTooth[]
  procedures: ChartProcedure[]
}

const enc = encodeURIComponent

export const clinicalApi = {
  options: () => apiFetch<ClinicalOptions>('/api/clinic/clinical-options'),
  chart: (personId: string) => apiFetch<PatientChart>(`/api/clinic/patients/${enc(personId)}/chart`),
  recordFinding: (
    personId: string,
    finding: {
      toothCode: string
      surfaces: string | null
      conditionType: string
      status: string
      grade: number | null
      note: string | null
    },
  ) =>
    apiFetch<{ findings: ChartFinding[] }>(
      `/api/clinic/patients/${enc(personId)}/findings`,
      jsonBody({ findings: [finding] }),
    ),
  markEnteredInError: (findingId: string) =>
    apiFetch<{ id: string; status: string }>(`/api/clinic/findings/${enc(findingId)}/entered-in-error`, jsonBody({})),
  linkTooth: (
    procedureId: string,
    body: { toothCode: string; surfaces: string | null; addressesConditionIds: string[] },
  ) => apiFetch<{ id: string }>(`/api/clinic/procedures/${enc(procedureId)}/teeth`, jsonBody(body)),
  startSession: (procedureId: string, body: { performedBy: string; assistantId: string | null }) =>
    apiFetch<{ id: string; sessionNumber: number; visitId: string | null; procedureStatus: string }>(
      `/api/clinic/procedures/${enc(procedureId)}/sessions`,
      jsonBody(body),
    ),
  trail: (personId: string) => apiFetch<ClinicalTrail>(`/api/clinic/patients/${enc(personId)}/clinical-trail`),
  completeSession: (
    sessionId: string,
    body: { progressNote: string | null; nextStepNote: string | null; dictatedBy: string | null; treated: string[] },
  ) =>
    apiFetch<{ id: string; sessionNumber: number; procedureStatus: string; completedSessions: number; plannedSessions: number }>(
      `/api/clinic/sessions/${enc(sessionId)}/complete`,
      jsonBody(body),
    ),
  correctSession: (sessionId: string, body: { progressNote: string | null; nextStepNote: string | null; reason: string }) =>
    apiFetch<{ id: string; progressNote: string | null; nextStepNote: string | null }>(
      `/api/clinic/sessions/${enc(sessionId)}/corrections`,
      jsonBody(body),
    ),
  unlinkTooth: (procedureId: string, linkId: string) =>
    apiFetch<{ id: string; toothCode: string }>(`/api/clinic/procedures/${enc(procedureId)}/teeth/${enc(linkId)}`, {
      method: 'DELETE',
    }),
}
