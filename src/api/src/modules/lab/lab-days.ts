/** The days on an order: each in turn, none after today except the one the labo named. */

import { unprocessable } from '../../shared/errors/AppError.js'

/** `earliest`: the step before this one, when there was one. */
export function checkDay(day: string, field: string, { today, earliest }: { today: string; earliest?: string | null }): void {
  if (day > today) throw unprocessable('LAB_DAY_AFTER_TODAY', undefined, field)
  if (earliest != null && day < earliest) throw unprocessable('LAB_DAY_TOO_EARLY', undefined, field)
}

export function checkDue(dueOn: string, sentOn: string): void {
  if (dueOn < sentOn) throw unprocessable('LAB_DUE_BEFORE_SENT', undefined, 'dueOn')
}
