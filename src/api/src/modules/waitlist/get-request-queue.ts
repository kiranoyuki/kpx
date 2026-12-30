/** The reception queue of online requests (slice S17), oldest first. */

import type { Transactor } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { vietnameseName } from '../services/domain/names.js'
import { showReference } from './domain/request.js'
import { requestsIn } from './waitlist.repository.js'

export interface QueuedRequest {
  id: string
  reference: string
  fullName: string
  phone: string
  email: string | null
  preferredDate: string
  preferredPeriod: string
  service: string | null
  serviceVi: string | null
  note: string | null
  status: string
  submitted: string
  /** Someone on file with the same phone: a hint for reception, never a link. */
  phoneMatch: { personId: string; name: string } | null
  handled: { by: string; at: string; appointmentId: string | null; declineReason: string | null } | null
}

export function getRequestQueue(tx: Transactor, status: string): { requests: QueuedRequest[] } {
  return tx.read((t) => ({
    requests: requestsIn(t, status).map((r) => ({
      id: r.id, reference: showReference(r.reference_code), fullName: r.full_name, phone: r.phone, email: r.email,
      preferredDate: r.preferred_date, preferredPeriod: r.preferred_period, service: r.service, serviceVi: vietnameseName(r.service_description), note: r.note, status: r.status,
      submitted: canonicalStamp(r.submitted_at),
      phoneMatch: r.match_id === null || r.match_name === null ? null : { personId: r.match_id, name: r.match_name },
      handled: r.handled_by === null || r.handled_at === null ? null
        : { by: r.handled_by, at: canonicalStamp(r.handled_at), appointmentId: r.appointment_id, declineReason: r.decline_reason },
    })),
  }))
}
