/** The end-of-shift sweep endpoint (slice S12). */

import { apiFetch } from '../../shared/api/client'
import type { ClinicMoment } from '../reception/api'

export const SWEEPS = ['waits', 'payments', 'lab', 'calls'] as const
export type Sweep = (typeof SWEEPS)[number]

export interface SweepRow {
  kind: 'wait' | 'task'
  id: string
  visitId: string | null
  patient: string
  /** A wait's reason or a task's type. */
  what: string
  detail: string | null
  owner: string
  nextDue: ClinicMoment | null
  overdue: boolean
}

export const endOfShiftApi = {
  get: () => apiFetch<{ now: ClinicMoment; sweeps: Record<Sweep, SweepRow[]> }>('/api/clinic/end-of-shift'),
}
