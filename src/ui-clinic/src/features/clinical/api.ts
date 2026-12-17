/**
 * Clinical-record API shapes and calls (slice S5). Types mirror the API's
 * DTOs; the API owns every rule, so nothing here decides one.
 */

import { apiFetch } from '../../shared/api/client'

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
  observedAt: string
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

export interface PatientChart {
  personId: string
  patientId: string
  patientName: string
  openVisit: { id: string; status: string } | null
  findings: ChartFinding[]
  procedureTeeth: ChartProcedureTooth[]
}

const enc = encodeURIComponent

export const clinicalApi = {
  options: () => apiFetch<ClinicalOptions>('/api/clinic/clinical-options'),
  chart: (personId: string) => apiFetch<PatientChart>(`/api/clinic/patients/${enc(personId)}/chart`),
}
