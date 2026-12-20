/** The follow-up endpoints (slice S12): the queue, one task, attempts, moving a task on. */

import { apiFetch, jsonBody } from '../../shared/api/client'
import type { ClinicMoment } from '../reception/api'

export const CHANNELS = ['Phone', 'Zalo', 'SMS', 'Email', 'InPerson', 'Other'] as const
export const OUTCOMES = ['Reached', 'NoAnswer', 'CallbackRequested', 'WrongNumber', 'Declined', 'Other'] as const
export type Channel = (typeof CHANNELS)[number]
export type Outcome = (typeof OUTCOMES)[number]

/** What each outcome must carry — the same table the API checks (`domain/follow-up.ts`). */
export const NEEDS_NOTE: ReadonlySet<Outcome> = new Set(['Reached'])
export const NEEDS_NEXT: ReadonlySet<Outcome> = new Set(['NoAnswer', 'WrongNumber', 'CallbackRequested'])

export interface FollowUp {
  id: string
  personId: string
  patient: string
  visitId: string | null
  source: string
  taskType: string
  title: string
  instructions: string | null
  owner: string
  due: ClinicMoment
  status: string
  overdue: boolean
  lastAttempt: ClinicMoment | null
  nextAttempt: ClinicMoment | null
  outcome: string | null
  cancelledReason: string | null
  /** Who opened the task, and when (slice S14). */
  openedBy: string
  opened: ClinicMoment
}

export interface Attempt {
  id: string
  at: ClinicMoment
  by: string
  channel: string
  outcome: string
  note: string | null
  nextAttempt: ClinicMoment | null
}

export interface AttemptBody {
  channel: Channel
  outcome: Outcome
  note: string | null
  nextDate: string | null
  nextTime: string | null
}

const enc = encodeURIComponent

export const followUpsApi = {
  queue: (all: boolean) => apiFetch<{ tasks: FollowUp[] }>(`/api/clinic/follow-up-tasks${all ? '?all=1' : ''}`),
  get: (id: string) => apiFetch<FollowUp & { attempts: Attempt[] }>(`/api/clinic/follow-up-tasks/${enc(id)}`),
  attempt: (id: string, body: AttemptBody) =>
    apiFetch<{ taskStatus: string }>(`/api/clinic/follow-up-tasks/${enc(id)}/attempts`, jsonBody(body)),
  move: (id: string, body: { status: 'InProgress' | 'Done' | 'Cancelled'; outcome?: string; reason?: string }) =>
    apiFetch<{ status: string }>(`/api/clinic/follow-up-tasks/${enc(id)}/status`, jsonBody(body)),
}
