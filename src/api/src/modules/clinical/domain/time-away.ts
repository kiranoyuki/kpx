/**
 * Whether a patient has been away so long that their clinical record may no
 * longer say what is in their mouth. Pure; `get-chart.ts` reads the days.
 *
 * It is counted between the days the clinic had them there, not from the exam: a
 * patient cleaned every six months has not been away, however old the exam is.
 * Once found it holds, also at the next visit, until they are examined again.
 */

import { compare, isAfter, type LocalDate } from '../../../shared/time.js'

/** The owner's number (`decisions.md`, 2026-12-28). */
const YEARS_AWAY = 1

const wholeYears = (from: LocalDate, to: LocalDate): number =>
  Number(to.slice(0, 4)) - Number(from.slice(0, 4)) - (to.slice(5) < from.slice(5) ? 1 : 0)

export interface TimeAway {
  years: number
  /** The last day they were there before it. */
  lastHere: LocalDate
}

/** The longest time away since the last exam, or null for none of a year or more. */
export function timeAway(lastExam: LocalDate, here: readonly LocalDate[]): TimeAway | null {
  let longest: TimeAway | null = null
  let before = lastExam
  for (const day of here.filter((d) => isAfter(d, lastExam)).sort(compare)) {
    const years = wholeYears(before, day)
    if (years >= YEARS_AWAY && years > (longest?.years ?? 0)) longest = { years, lastHere: before }
    before = day
  }
  return longest
}
