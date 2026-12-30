/**
 * Cancel an order ("Huỷ phiếu"): it was put under the wrong plan, or the work is
 * not wanted any more. It stays to be read, with the reason, and its cost no
 * longer counts. Already cancelled: `LAB_ORDER_MOVED_ON`, 409.
 */

import { clinicDateOf } from '../../shared/time.js'
import { orderIn } from './get-order.js'
import { insertOrderEvent, updateOrder } from './lab.repository.js'
import type { LabDeps } from './send-work.js'

export function cancelOrder({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: { orderId: string; reason: string } }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const { id, last, lab_id } = orderIn(t, input.orderId, clinicDateOf(at), ['Late', 'Out', 'Back', 'Fitted'])
    updateOrder(t, id, { cancelled_at: at, cancel_reason: input.reason })
    insertOrderEvent(t, { id: ids.next(), orderId: id, event: 'Cancelled', tripNumber: last.number, labId: lab_id, doneBy: actingUserId, recordedBy, at })
    return { id }
  })
}
