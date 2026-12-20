/**
 * A month of one staff member's commission (slice S19), for the payroll
 * group: what was earned, on which session, at which rule, from which base.
 * Module 8 keeps rates and entries from the staff they concern, so there is
 * no "my commission" read here (see the PR's decisions).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { earningStaff, entriesOf } from './commission.repository.js'

export interface CommissionLine {
  id: string
  earnedOn: string
  sessionId: string | null
  work: string | null
  rule: { id: string; type: string; value: number; scope: string }
  baseVnd: number
  amountVnd: number
  settled: boolean
}

export interface Commission {
  staff: { id: string; name: string }
  month: string
  entries: CommissionLine[]
  totalVnd: number
}

const scopeOf = (r: { staff_id: string | null; service_category_id: string | null }) =>
  r.staff_id !== null ? 'contract' : r.service_category_id !== null ? 'category' : 'role'

export function getCommission({ tx, clock, staffId, month }: { tx: Transactor; clock: Clock; staffId: string; month: string | null }): Commission {
  const m = month ?? clinicDateOf(clock.now()).slice(0, 7)
  return tx.read((t) => {
    const found = entriesOf(t, staffId)
    if (found.staff === undefined) throw notFound('NOT_FOUND')
    const entries = found.rows
      .map((r) => ({
        id: r.id,
        earnedOn: clinicDateOf(instantOfStored(r.earned_at)),
        sessionId: r.session_id,
        work: r.work,
        rule: { id: r.commission_rule_id, type: r.commission_type, value: Number(r.commission_value), scope: scopeOf(r) },
        baseVnd: Number(r.commission_base),
        amountVnd: Number(r.amount),
        settled: r.status !== 'Pending',
      }))
      .filter((e) => e.earnedOn.startsWith(m))
    return { staff: found.staff, month: m, entries, totalVnd: entries.reduce((s, e) => s + e.amountVnd, 0) }
  })
}

/** Who earns commission (slice S19.3): the staff picker on the payroll side. */
export const getEarningStaff = ({ tx }: { tx: Transactor }): { staff: { id: string; name: string; role: string }[] } => tx.read((t) => ({ staff: earningStaff(t) }))
