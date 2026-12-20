/**
 * Recording a commission entry (slice S19): the API's port of module 8's
 * entry triggers. Every entry goes through here, the earner included, so a
 * wrong entry is refused by code however it was put together.
 *
 * | Rule | Code                                 | Why |
 * |------|--------------------------------------|-----|
 * | 53   | `CE_AMOUNT_NOT_PER_RULE`             | the amount is what the cited rule pays on the base |
 * | 54   | `CE_RULE_NOT_YET_IN_FORCE`           | the rule was in force on the day it was earned |
 * | 55   | `CE_BASE_NOT_SESSION_VALUE`          | the base is the session's `billable_amount` |
 * | 56   | `CE_NOT_APPLICABLE_RULE`             | the cited rule is the one the precedence resolves (`domain/commission.ts`) |
 * | 58   | `CE_MUST_HAVE_WORKED`                | the staff member performed or assisted the session |
 * | 59   | `CE_MUST_HAVE_WORKED_COMPLETED`      | the session is completed |
 * | 60   | `CE_MUST_HAVE_WORKED_NO_FREE_REWORK` | free rework earns nothing: the clinic was at fault |
 * | 61   | `CE_NOT_OWN_TREATMENT`               | the staff member is not the patient |
 * | 62–63 | `CE_SETTLES_*`                      | written straight into a pay period: the staff member's own, covering the day (`settle-entry.ts`) |
 *
 * Rule 57 (an entry's facts never change) holds by structure: the only update
 * to `commission_entry` is its settlement (`commission-entry-writes.test.ts`).
 */

import type { Tx } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { getRule, insertEntry, rulesInForce, sessionWork, staffRole } from './commission.repository.js'
import { amountFor, applicableRule } from './domain/commission.js'
import { checkSettlement } from './settle-entry.js'
import { payPeriod } from '../payroll/payroll.repository.js'

export interface EntryToRecord {
  id: string
  staffId: string
  sessionId: string
  ruleId: string
  baseVnd: number
  amountVnd: number
  /** When it was earned, as the API's clock read it. */
  earnedAt: string
  /** A draft pay period already open for that day, which the entry joins as it is written. */
  payrollRecordId?: string | null
}

export function recordCommissionEntry(t: Tx, e: EntryToRecord): void {
  const work = sessionWork(t, e.sessionId)
  if (work === undefined) throw notFound('NOT_FOUND')
  const rule = getRule(t, e.ruleId)
  if (rule === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'ruleId')
  const earnedOn = clinicDateOf(instantOfStored(e.earnedAt))
  const staff = staffRole(t, e.staffId)

  if (e.amountVnd !== amountFor(rule, e.baseVnd)) throw unprocessable('CE_AMOUNT_NOT_PER_RULE')
  if (rule.effective_from > earnedOn) throw unprocessable('CE_RULE_NOT_YET_IN_FORCE')
  if (work.billable_amount === null || e.baseVnd !== Number(work.billable_amount)) throw unprocessable('CE_BASE_NOT_SESSION_VALUE')
  const applicable = staff === undefined ? undefined : applicableRule(rulesInForce(t, staff.role, earnedOn), e.staffId, work.service_category_id)
  if (applicable?.id !== rule.id) throw unprocessable('CE_NOT_APPLICABLE_RULE')
  if (e.staffId !== work.performed_by && e.staffId !== work.assistant_id) throw unprocessable('CE_MUST_HAVE_WORKED')
  if (work.status !== 'Completed') throw unprocessable('CE_MUST_HAVE_WORKED_COMPLETED')
  if (work.free_rework === 1) throw unprocessable('CE_MUST_HAVE_WORKED_NO_FREE_REWORK')
  if (staff?.user_id === work.patient_user_id) throw unprocessable('CE_NOT_OWN_TREATMENT')
  if ((e.payrollRecordId ?? null) !== null) {
    const record = payPeriod(t, e.payrollRecordId as string)
    if (record === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'payrollRecordId')
    checkSettlement(e, record, 'insert')
  }

  insertEntry(t, e)
}
