/**
 * Put an order right ("Sửa phiếu labo"): another labo, the shade, the day the
 * last trip is due, and what the trips cost. Each thing that changed is a line
 * of its own in the record book, with what it was.
 *
 * | Rule | Code                  | Field     | Status |
 * |------|-----------------------|-----------|--------|
 * | —    | `LAB_ORDER_MOVED_ON`  |           | 409 — it was cancelled |
 * | —    | `LAB_NAME_TAKEN`      | `labName` | 409 |
 * | —    | `LAB_DUE_BEFORE_SENT` | `dueOn`   | 422 |
 * | —    | `LAB_REDO_FREE`       | `costs`   | 422 — that trip costs nothing |
 */

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import { mayCost } from './domain/lab-order.js'
import { orderIn } from './get-order.js'
import { checkDue } from './lab-days.js'
import { insertOrderEvent, labs, updateOrder, updateTrip, type NewOrderEvent } from './lab.repository.js'
import { addNewLab, type WhichLab } from './new-lab.js'
import type { LabDeps } from './send-work.js'

export interface ChangeOrderInput {
  orderId: string
  lab: WhichLab
  shade: string | null
  dueOn: string
  /** The trips whose cost is given; any other keeps its own. Null: not known. */
  costs: Array<{ number: number; costVnd: number | null }>
}

export function changeOrder({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: ChangeOrderInput }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const order = orderIn(t, input.orderId, clinicDateOf(at), ['Late', 'Out', 'Back', 'Fitted'])
    checkDue(input.dueOn, order.last.sent_on)
    const labId = 'labId' in input.lab ? input.lab.labId
      : addNewLab(t, { name: input.lab.labName, phone: input.lab.labPhone }, 'labName', { id: ids.next(), by: recordedBy, at })
    const say = (event: NewOrderEvent['event'], was: string | number | null, now: string | number | null, tripNumber = order.last.number) => {
      if (was === now) return false
      const words = (v: string | number | null) => (v === null ? null : String(v))
      insertOrderEvent(t, { id: ids.next(), orderId: order.id, event, tripNumber, labId, was: words(was), now: words(now), doneBy: actingUserId, recordedBy, at })
      return true
    }

    if (labId !== order.lab_id) {
      // First, so a labo there is not is refused before its name is needed.
      updateOrder(t, order.id, { lab_id: labId })
      say('LabChanged', order.lab, labs(t).find((l) => l.id === labId)?.name ?? null)
    }
    if (say('ShadeChanged', order.shade, input.shade)) updateOrder(t, order.id, { shade: input.shade })
    if (say('DueChanged', order.last.due_on, input.dueOn)) updateTrip(t, order.last.id, { due_on: input.dueOn })
    for (const { number, costVnd } of input.costs) {
      const trip = order.trips.find((x) => x.number === number)
      if (trip === undefined) throw notFound('NOT_FOUND')
      if (!mayCost(trip.reason)) throw unprocessable('LAB_REDO_FREE', undefined, 'costs')
      if (say('CostChanged', trip.cost_vnd, costVnd, number)) updateTrip(t, trip.id, { cost_vnd: costVnd })
    }
    return { id: order.id }
  })
}
