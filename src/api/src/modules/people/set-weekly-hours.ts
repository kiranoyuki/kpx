/**
 * "Giờ làm việc": the hours a doctor works every week, which the calendar shows
 * and the next free slot is looked for in. The whole week is sent; a day can
 * have several stretches, so a midday break is kept. One-off days (a holiday)
 * are other rows of the same table and stay as they are.
 *
 * | Rule | Code                        | Status | Field   | How |
 * |------|-----------------------------|--------|---------|-----|
 * | —    | `SCHEDULE_DOCTORS_ONLY`     | 422    | —       | only doctors are booked by their hours |
 * | —    | `SCHEDULE_END_BEFORE_START` | 422    | `hours` | the constraint of the same name |
 * | —    | `SCHEDULE_OVERLAP`          | 422    | `hours` | two stretches of one day are apart |
 *
 * A stretch that has not changed keeps its row, and the note on it.
 */

import type { Transactor } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { deleteHours, getStaffProfile, insertHours, weeklyHours } from './people.repository.js'

export interface Stretch {
  /** 0 is Sunday. */
  weekday: number
  from: string
  until: string
}

const same = (a: Stretch, b: Stretch): boolean => a.weekday === b.weekday && a.from === b.from && a.until === b.until

export function setWeeklyHours({ input, tx, ids }: { input: { staffId: string; hours: Stretch[] }; tx: Transactor; ids: Ids }): { id: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (staff.role !== 'Doctor') throw unprocessable('SCHEDULE_DOCTORS_ONLY')
    if (input.hours.some((h) => h.until <= h.from)) throw unprocessable('SCHEDULE_END_BEFORE_START', undefined, 'hours')
    if (input.hours.some((a, i) => input.hours.some((b, j) => i < j && a.weekday === b.weekday && a.from < b.until && b.from < a.until))) {
      throw unprocessable('SCHEDULE_OVERLAP', undefined, 'hours')
    }
    const were = weeklyHours(t, staff.id)
    for (const h of were) if (!input.hours.some((x) => same(x, h))) deleteHours(t, h.id)
    for (const h of input.hours) if (!were.some((x) => same(x, h))) insertHours(t, { id: ids.next(), doctorId: staff.id, ...h })
    return { id: staff.id }
  })
}
