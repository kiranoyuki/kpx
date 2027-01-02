/**
 * The work goes back to the labo ("Gửi lại"): after a try-in, or to be made
 * again, as often as it takes. Fitted work can go back too, also once its plan
 * is completed.
 *
 * | Rule | Code                    | Field     | Status |
 * |------|-------------------------|-----------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`    |           | 409 — it is at the labo, or cancelled |
 * | —    | `PLAN_CLOSED`           |           | 409 — only for a cancelled plan |
 * | —    | `LAB_ITEM_ALREADY_SENT` |           | 409 — a service in it is on a later order |
 * | —    | `LAB_REMOVED`           |           | 409 — put another labo on the order first |
 * | —    | `LAB_REDO_FREE`         | `prices`  | 422 — only the clinic's own mistake can cost more |
 * | —    | `LAB_DAY_AFTER_TODAY`   | `sentOn`  | 422 |
 * | —    | `LAB_DAY_TOO_EARLY`     | `sentOn`  | 422 — before it came back, or was fitted |
 * | —    | `LAB_DUE_BEFORE_SENT`   | `dueOn`   | 422 |
 */

import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import { mayCost, type AgainReason, type TripPrice } from './domain/lab-order.js'
import { onOpenOrder, orderIn } from './get-order.js'
import { linesFor, type GivenPrice } from './given-lines.js'
import { checkDay, checkDue } from './lab-days.js'
import { insertOrderEvent, insertTrip, itemsIn, updateOrder } from './lab.repository.js'
import { refuseRemoved } from './remove-lab.js'
import type { LabDeps } from './send-work.js'

export interface SendAgainInput {
  orderId: string
  reason: AgainReason
  instructions: string
  sentOn: string
  dueOn: string
  /** What the labo asks on the clinic's mistake: one amount for each service. One left out is not known yet. */
  prices: readonly GivenPrice[]
}

export function sendAgain({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: SendAgainInput }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const today = clinicDateOf(at)
    const order = orderIn(t, input.orderId, today, ['Back', 'Fitted'])
    if (order.plan_status === 'Cancelled') throw conflict('PLAN_CLOSED')
    const items = itemsIn(t, [order.id]).map((i) => i.procedure_id)
    if (onOpenOrder(t, order.plan_id, items, order.id)) throw conflict('LAB_ITEM_ALREADY_SENT')
    refuseRemoved(t, order.lab_id)
    if (!mayCost(input.reason) && input.prices.some((p) => (p.priceVnd ?? 0) > 0)) throw unprocessable('LAB_REDO_FREE', undefined, 'prices')
    checkDay(input.sentOn, 'sentOn', { today, earliest: order.fitted_on ?? order.last.returned_on })
    checkDue(input.dueOn, input.sentOn)

    const number = order.last.number + 1
    insertTrip(t, {
      id: ids.next(), orderId: order.id, number, reason: input.reason, instructions: input.instructions, sentOn: input.sentOn, dueOn: input.dueOn,
      prices: items.flatMap((id): TripPrice[] => (mayCost(input.reason) ? linesFor(id, 1, input.prices) : [{ procedureId: id, item: null, unit: null, priceVnd: 0, units: 1 }])),
    })
    updateOrder(t, order.id, { fitted_on: null })
    insertOrderEvent(t, { id: ids.next(), orderId: order.id, event: 'Sent', tripNumber: number, labId: order.lab_id, doneBy: actingUserId, recordedBy, at })
    return { id: order.id }
  })
}
