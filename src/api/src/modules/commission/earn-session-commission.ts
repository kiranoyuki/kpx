/**
 * Earning commission on a session (slice S19), inside the caller's write.
 *
 * A session earns once its work is **completed** and its value is **bound by
 * an issued invoice**: a draft line can still be taken off, and an entry's
 * facts never change (rule 57). So this runs at both moments, completing a
 * session and issuing an invoice, and earns at whichever comes second. It is
 * idempotent: someone already paid for a session is skipped (`uq_ce_session`).
 *
 * The doctor who performed it and the assistant each earn at the rate that
 * applies to them (`domain/commission.ts`). Nobody earns on free rework
 * (rule 60) or on their own treatment (rule 61), and a role with no rate (a
 * manager at the chair) earns nothing. Each entry still passes the full
 * check in `recordCommissionEntry`.
 *
 * If a draft pay period is already open for that staff member and that day
 * (slice S19.2), the entry joins it as it is written and the period's
 * commission total is brought up to date.
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import { entryExists, pricedByIssuedInvoice, rulesInForce, sessionWork, staffRole } from './commission.repository.js'
import { amountFor, applicableRule } from './domain/commission.js'
import { recordCommissionEntry, type EntryToRecord } from './record-entry.js'
import { draftPeriodCovering, refreshTotals } from '../payroll/payroll.repository.js'

export function earnSessionCommission(t: Tx, { sessionId, at, ids }: { sessionId: string; at: Instant; ids: Ids }): EntryToRecord[] {
  const work = sessionWork(t, sessionId)
  if (work === undefined || work.status !== 'Completed' || work.billable_amount === null) return []
  if (!pricedByIssuedInvoice(t, work) || work.free_rework === 1) return []

  const earnedOn = clinicDateOf(at)
  const workers = [...new Set([work.performed_by, work.assistant_id].filter((s): s is string => s !== null))]
  const earned: EntryToRecord[] = []
  for (const staffId of workers) {
    if (entryExists(t, staffId, sessionId)) continue
    const staff = staffRole(t, staffId)
    if (staff === undefined || staff.user_id === work.patient_user_id) continue
    const rule = applicableRule(rulesInForce(t, staff.role, earnedOn), staffId, work.service_category_id)
    if (rule === undefined) continue
    const baseVnd = Number(work.billable_amount)
    const open = draftPeriodCovering(t, staffId, earnedOn)
    const entry = { id: ids.next(), staffId, sessionId, ruleId: rule.id, baseVnd, amountVnd: amountFor(rule, baseVnd), earnedAt: at, payrollRecordId: open?.id ?? null }
    recordCommissionEntry(t, entry)
    if (open !== undefined) refreshTotals(t, open.id)
    earned.push(entry)
  }
  return earned
}
