/**
 * The work came back from the labo ("Đã nhận"). It can also say what a service
 * costs, when that was not known on sending; a price already written stays.
 *
 * | Rule | Code                  | Field        | Status |
 * |------|-----------------------|--------------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`  |              | 409 — it is not at the labo |
 * | —    | `LAB_DAY_AFTER_TODAY` | `returnedOn` | 422 |
 * | —    | `LAB_DAY_TOO_EARLY`   | `returnedOn` | 422 — before it was sent |
 */

import { clinicDateOf } from '../../shared/time.js'
import { orderIn } from './get-order.js'
import { checkDay } from './lab-days.js'
import { insertOrderEvent, updatePrice, updateTrip } from './lab.repository.js'
import { priceIn, type GivenPrice, type LabDeps } from './send-work.js'

export function receiveWork({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: { orderId: string; returnedOn: string; prices: readonly GivenPrice[] } }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const today = clinicDateOf(at)
    const { id, last, lab_id } = orderIn(t, input.orderId, today, ['Late', 'Out'])
    checkDay(input.returnedOn, 'returnedOn', { today, earliest: last.sent_on })
    updateTrip(t, last.id, { returned_on: input.returnedOn })
    for (const { procedureId, priceVnd } of last.prices) if (priceVnd === null) updatePrice(t, last.id, procedureId, priceIn(input.prices, procedureId))
    insertOrderEvent(t, { id: ids.next(), orderId: id, event: 'Returned', tripNumber: last.number, labId: lab_id, doneBy: actingUserId, recordedBy, at })
    return { id }
  })
}
