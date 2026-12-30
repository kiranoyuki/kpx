/**
 * The work is in the patient's mouth ("Đã gắn"), which closes the order. The
 * service itself is finished where it always is, by recording its session.
 *
 * | Rule | Code                  | Field      | Status |
 * |------|-----------------------|------------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`  |            | 409 — it is not back, or fitted already |
 * | —    | `LAB_DAY_AFTER_TODAY` | `fittedOn` | 422 |
 * | —    | `LAB_DAY_TOO_EARLY`   | `fittedOn` | 422 — before it came back |
 */

import { clinicDateOf } from '../../shared/time.js'
import { orderIn } from './get-order.js'
import { checkDay } from './lab-days.js'
import { insertOrderEvent, updateOrder } from './lab.repository.js'
import type { LabDeps } from './send-work.js'

export function fitWork({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: { orderId: string; fittedOn: string } }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const today = clinicDateOf(at)
    const { id, last, lab_id } = orderIn(t, input.orderId, today, ['Back'])
    checkDay(input.fittedOn, 'fittedOn', { today, earliest: last.returned_on })
    updateOrder(t, id, { fitted_on: input.fittedOn })
    insertOrderEvent(t, { id: ids.next(), orderId: id, event: 'Fitted', tripNumber: last.number, labId: lab_id, doneBy: actingUserId, recordedBy, at })
    return { id }
  })
}
