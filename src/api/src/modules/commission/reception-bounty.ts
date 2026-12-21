/**
 * Receptionist bounties (slice S20.3). A receptionist earns a fixed bounty for:
 *   - a **new patient** they registered, once that patient completes a first
 *     visit (cr-05: "per new patient completing a first visit");
 *   - a **follow-up** they booked (`appointment.followed_up_by`), once the
 *     patient comes back and the visit closes (cr-06: "per completed
 *     follow-up booking").
 *
 * Both are earned when the desk closes the visit, inside that write. Each is
 * a performance-log row plus the commission entry it pays, and both pass
 * through `logReceptionistPerformance`:
 *
 * | Rule | Code                       | Why |
 * |------|----------------------------|-----|
 * | 72   | `RPL_NOT_A_RECEPTIONIST`   | only a receptionist earns a reception bounty |
 * | 53   | `CE_AMOUNT_NOT_PER_RULE`   | the amount is what the rule pays |
 * | 54   | `CE_RULE_NOT_YET_IN_FORCE` | the rule was in force that day |
 * | 56   | `CE_NOT_APPLICABLE_RULE`   | it is the receptionist rule for this event |
 * | 62–63 | `CE_SETTLES_*`            | a draft run already open for the day takes it as it is written |
 *
 * The earner skips what would be refused. A doctor who booked a follow-up
 * earns no bounty, and closing the visit goes ahead. Each patient's
 * registration and each follow-up appointment pays once
 * (`uq_rpl_new_patient`, `uq_rpl_follow_up`).
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, instantOfStored, type Instant } from '../../shared/time.js'
import { draftPeriodCovering, refreshTotals } from '../payroll/payroll.repository.js'
import {
  bountyLogged, closedBefore, eventRuleInForce, getRule, insertEventEntry, insertPerformanceLog, staffOfUserId, staffRole, visitFacts,
  type BountyEventType,
} from './commission.repository.js'
import { amountFor } from './domain/commission.js'
import { checkSettlement } from './settle-entry.js'

export interface Bounty {
  logId: string
  entryId: string
  receptionistId: string
  eventType: BountyEventType
  patientId: string
  appointmentId: string | null
  occurredAt: string
  ruleId: string
  amountVnd: number
}

export function logReceptionistPerformance(t: Tx, b: Bounty): void {
  if (staffRole(t, b.receptionistId)?.role !== 'Receptionist') throw unprocessable('RPL_NOT_A_RECEPTIONIST', undefined, 'receptionistId')
  const rule = getRule(t, b.ruleId)
  if (rule === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'ruleId')
  const on = clinicDateOf(instantOfStored(b.occurredAt))
  if (b.amountVnd !== amountFor(rule, 0)) throw unprocessable('CE_AMOUNT_NOT_PER_RULE')
  if (rule.effective_from > on) throw unprocessable('CE_RULE_NOT_YET_IN_FORCE')
  if (eventRuleInForce(t, b.eventType, on)?.id !== rule.id) throw unprocessable('CE_NOT_APPLICABLE_RULE')

  const open = draftPeriodCovering(t, b.receptionistId, on)
  if (open !== undefined) checkSettlement({ staffId: b.receptionistId, earnedAt: b.occurredAt }, open, 'insert')
  insertPerformanceLog(t, { id: b.logId, receptionistId: b.receptionistId, eventType: b.eventType, patientId: b.patientId, appointmentId: b.appointmentId, occurredAt: b.occurredAt })
  insertEventEntry(t, { id: b.entryId, staffId: b.receptionistId, logId: b.logId, ruleId: b.ruleId, amountVnd: b.amountVnd, earnedAt: b.occurredAt, payrollRecordId: open?.id ?? null })
  if (open !== undefined) refreshTotals(t, open.id)
}

/** Closing a visit: the bounties it completes, if a receptionist earned them. */
export function creditReception(t: Tx, { visitId, at, ids }: { visitId: string; at: Instant; ids: Ids }): Bounty[] {
  const facts = visitFacts(t, visitId)
  if (facts?.patient_id == null) return []
  const patientId = facts.patient_id
  const on = clinicDateOf(at)
  const candidates: Array<{ eventType: BountyEventType; userId: string | null; appointmentId: string | null; already: boolean }> = [
    { eventType: 'NewPatientRegistered', userId: facts.registered_by, appointmentId: facts.appointment_id,
      already: closedBefore(t, facts.person_id, visitId) || bountyLogged(t, 'NewPatientRegistered', { patientId }) },
    { eventType: 'SuccessfulFollowUp', userId: facts.followed_up_by, appointmentId: facts.appointment_id,
      already: facts.appointment_id === null || bountyLogged(t, 'SuccessfulFollowUp', { appointmentId: facts.appointment_id }) },
  ]
  const earned: Bounty[] = []
  for (const c of candidates) {
    if (c.userId === null || c.already) continue
    const staff = staffOfUserId(t, c.userId)
    const rule = eventRuleInForce(t, c.eventType, on)
    if (staff?.role !== 'Receptionist' || rule === undefined) continue
    const bounty = { logId: ids.next(), entryId: ids.next(), receptionistId: staff.id, eventType: c.eventType, patientId, appointmentId: c.appointmentId, occurredAt: at, ruleId: rule.id, amountVnd: amountFor(rule, 0) }
    logReceptionistPerformance(t, bounty)
    earned.push(bounty)
  }
  return earned
}
