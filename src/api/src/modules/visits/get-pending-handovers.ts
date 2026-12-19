/**
 * Tickets waiting for an answer (slice S8.3): the assistant's "patients sent
 * to me" list. A simple projection (`conventions.md` §2), oldest first; who
 * may answer each one is decided when they try (`domain/handover.ts`).
 */

import type { Transactor } from '@kpx/db'

import { moment, type ClinicMoment } from './get-queue.js'
import { listPendingHandovers } from './visits.repository.js'

export interface PendingHandover {
  id: string
  visitId: string
  kind: string
  patient: string
  chair: string | null
  /** The booked clinic wall time, `HH:MM`, or null for a walk-in. */
  appointmentTime: string | null
  from: string
  /** A named recipient, or null when the ticket went to a role. */
  to: string | null
  toRole: string | null
  sent: ClinicMoment
}

export function getPendingHandovers(tx: Transactor): PendingHandover[] {
  return tx.read((t) =>
    listPendingHandovers(t).map((row) => ({
      id: row.id,
      visitId: row.visit_id,
      kind: row.kind,
      patient: row.patient,
      chair: row.chair,
      appointmentTime: row.scheduled_at === null ? null : row.scheduled_at.slice(11, 16),
      from: row.from_name,
      to: row.to_name,
      toRole: row.to_role,
      sent: moment(row.sent_at),
    })),
  )
}
