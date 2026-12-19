/**
 * What the wait form offers (slice S7.3): who can own a wait — anyone who
 * reaches the staff portal today — and the reasons the schema allows.
 */

import type { Transactor } from '@kpx/db'

import { WAIT_REASONS } from './add-visit-wait.js'
import { listHandoverStaff, listOwners } from './visits.repository.js'

export interface VisitOptions {
  owners: Array<{ id: string; fullName: string; role: string }>
  waitReasons: readonly string[]
  /** Doctors and assistants who can take over a visit now (S8.5). */
  handoverStaff: Array<{ staffId: string; fullName: string; role: string }>
}

export function getVisitOptions(tx: Transactor): VisitOptions {
  return tx.read((t) => ({
    owners: listOwners(t).map((o) => ({ id: o.id, fullName: o.full_name, role: o.role })),
    waitReasons: WAIT_REASONS,
    handoverStaff: listHandoverStaff(t).map((s) => ({ staffId: s.staff_id, fullName: s.full_name, role: s.role })),
  }))
}
