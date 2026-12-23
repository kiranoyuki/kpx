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

export interface ClinicalOptions {
  teeth: ChartTooth[]
  conditionTypes: Array<{ value: string; layer: 'existing' | 'finding'; wholeTooth: boolean }>
  severities: string[]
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
  layer: 'existing' | 'finding'
  status: 'Active' | 'Monitoring' | 'Resolved' | 'EnteredInError'
  severity: string | null
  note: string | null
  observedByName: string
  observedByRole: Role
  observedAt: string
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
  planTitle: string
  planStatus: string
  sequence: number
  service: string
  serviceVi: string | null
  material: string | null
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

export interface PatientChart {
  personId: string
  patientId: string
  patientName: string
  openVisit: { id: string; status: string } | null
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
      severity: string | null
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
    body: { toothCode: string; surfaces: string | null; addressesConditionId: string | null },
  ) => apiFetch<{ id: string }>(`/api/clinic/procedures/${enc(procedureId)}/teeth`, jsonBody(body)),
  startSession: (procedureId: string, body: { performedBy: string; assistantId: string | null }) =>
    apiFetch<{ id: string; sessionNumber: number; visitId: string | null; procedureStatus: string }>(
      `/api/clinic/procedures/${enc(procedureId)}/sessions`,
      jsonBody(body),
    ),
  trail: (personId: string) => apiFetch<ClinicalTrail>(`/api/clinic/patients/${enc(personId)}/clinical-trail`),
  completeSession: (
    sessionId: string,
    body: { progressNote: string | null; nextStepNote: string | null; dictatedBy: string | null },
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
