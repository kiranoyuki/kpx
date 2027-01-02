/**
 * Put an order right ("Sửa phiếu labo"): another labo, the shade, the day the
 * last trip is due, and what the labo asks for each service. Each thing that changed is a line
 * of its own in the record book, with what it was.
 *
 * | Rule | Code                  | Field     | Status |
 * |------|-----------------------|-----------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`  |           | 409 — it was cancelled |
 * | —    | `LAB_NAME_TAKEN`      | `labName` | 409 |
 * | —    | `LAB_REMOVED`         | `labId`   | 409 — the one it has may stay |
 * | —    | `LAB_DUE_BEFORE_SENT` | `dueOn`   | 422 |
 * | —    | `LAB_REDO_FREE`       | `prices`  | 422 — that trip costs nothing |
 */

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import { mayCost } from './domain/lab-order.js'
import { orderIn } from './get-order.js'
import { checkDue } from './lab-days.js'
import { insertOrderEvent, labs, updateOrder, updatePrice, updateTrip, type NewOrderEvent } from './lab.repository.js'
import { addNewLab, type WhichLab } from './new-lab.js'
import { refuseRemoved } from './remove-lab.js'
import type { GivenPrice, LabDeps } from './send-work.js'

export interface ChangeOrderInput {
  orderId: string
  lab: WhichLab
  shade: string | null
  dueOn: string
  /** By trip and service; any other keeps its own. Null: not known. */
  prices: ReadonlyArray<GivenPrice & { number: number }>
}

export function changeOrder({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: ChangeOrderInput }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const order = orderIn(t, input.orderId, clinicDateOf(at), ['Late', 'Out', 'Back', 'Fitted'])
    checkDue(input.dueOn, order.last.sent_on)
    const labId = 'labId' in input.lab ? input.lab.labId
      : addNewLab(t, { name: input.lab.labName, phone: input.lab.labPhone }, 'labName', { id: ids.next(), by: recordedBy, at })
    const say = (event: NewOrderEvent['event'], was: string | number | null, now: string | number | null, of: { tripNumber?: number; procedureId?: string } = {}) => {
      if (was === now) return false
      const words = (v: string | number | null) => (v === null ? null : String(v))
      insertOrderEvent(t, { id: ids.next(), orderId: order.id, event, tripNumber: order.last.number, ...of, labId, was: words(was), now: words(now), doneBy: actingUserId, recordedBy, at })
      return true
    }

    if (labId !== order.lab_id) {
      refuseRemoved(t, labId, 'labId')
      // First, so a labo there is not is refused before its name is needed.
      updateOrder(t, order.id, { lab_id: labId })
      say('LabChanged', order.lab, labs(t).find((l) => l.id === labId)?.name ?? null)
    }
    if (say('ShadeChanged', order.shade, input.shade)) updateOrder(t, order.id, { shade: input.shade })
    if (say('DueChanged', order.last.due_on, input.dueOn)) updateTrip(t, order.last.id, { due_on: input.dueOn })
    for (const { number, procedureId, priceVnd } of input.prices) {
      const trip = order.trips.find((x) => x.number === number)
      const is = trip?.prices.find((x) => x.procedureId === procedureId)
      if (trip === undefined || is === undefined) throw notFound('NOT_FOUND')
      if (!mayCost(trip.reason)) throw unprocessable('LAB_REDO_FREE', undefined, 'prices')
      const cost = (price: number | null) => (price === null ? null : price * is.units)
      if (say('CostChanged', cost(is.priceVnd), cost(priceVnd), { tripNumber: number, procedureId })) updatePrice(t, trip.id, procedureId, priceVnd)
    }
    return { id: order.id }
  })
}
