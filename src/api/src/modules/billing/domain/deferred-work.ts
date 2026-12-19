/**
 * Rule 108 — work the patient put off at the chair today is not charged
 * today (slice S9). Pure.
 *
 * Only today's decisions count, and only the latest one for the procedure:
 * "Another day" at 10:00 then "Add it now after all" at 10:20 is billable;
 * a procedure deferred last week and done today is billable too.
 */

import { clinicDateOf, instantOfStored, isAfter, type LocalDate } from '../../../shared/time.js'

export interface ChoiceAt {
  choice: string
  decidedAt: string
}

export function deferredToday(choices: readonly ChoiceAt[], today: LocalDate): boolean {
  let latest: { choice: string; at: string } | undefined
  for (const c of choices) {
    const at = instantOfStored(c.decidedAt)
    if (clinicDateOf(at) !== today) continue
    if (latest === undefined || isAfter(at, latest.at)) latest = { choice: c.choice, at }
  }
  return latest?.choice === 'AnotherDay'
}
