/**
 * The work came back from the labo ("Đã nhận"). It can also say what was made for a
 * service, and for how much, when a price was missing; one with all its prices stays.
 *
 * | Rule | Code                  | Field        | Status |
 * |------|-----------------------|--------------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`  |              | 409 — it is not at the labo |
 * | —    | `LAB_DAY_AFTER_TODAY` | `returnedOn` | 422 |
 * | —    | `LAB_DAY_TOO_EARLY`   | `returnedOn` | 422 — before it was sent |
 */

import { clinicDateOf } from '../../shared/time.js'
import { orderIn } from './get-order.js'
import { linesFor, listNew, type GivenPrice } from './given-lines.js'
import { checkDay } from './lab-days.js'
import { insertOrderEvent, replaceLines, updateTrip } from './lab.repository.js'
import type { LabDeps } from './send-work.js'

export function receiveWork({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: { orderId: string; returnedOn: string; prices: readonly GivenPrice[] } }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const today = clinicDateOf(at)
    const { id, last, lab_id } = orderIn(t, input.orderId, today, ['Late', 'Out'])
    checkDay(input.returnedOn, 'returnedOn', { today, earliest: last.sent_on })
    updateTrip(t, last.id, { returned_on: input.returnedOn })
    const missing = new Map(last.prices.filter((p) => p.priceVnd === null).map((p) => [p.procedureId, p.units]))
    const now = input.prices.filter((p) => missing.has(p.procedureId))
    for (const procedureId of new Set(now.map((p) => p.procedureId))) replaceLines(t, last.id, procedureId, linesFor(procedureId, missing.get(procedureId) ?? 1, now))
    listNew(t, lab_id, now, { nextId: () => ids.next(), by: recordedBy, at })
    insertOrderEvent(t, { id: ids.next(), orderId: id, event: 'Returned', tripNumber: last.number, labId: lab_id, doneBy: actingUserId, recordedBy, at })
    return { id }
  })
}
