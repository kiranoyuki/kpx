/**
 * Send work to a labo ("Gửi labo"): a new order for some of one plan's services,
 * and its first trip. An entry only: nothing is sent to the labo from here.
 *
 * | Rule | Code                    | Field          | Status |
 * |------|-------------------------|----------------|--------|
 * | —    | `PLAN_CLOSED`           |                | 409 |
 * | —    | `LAB_ITEM_NOT_OPEN`     | `procedureIds` | 422 — of another plan, or finished |
 * | —    | `LAB_ITEM_ALREADY_SENT` | `procedureIds` | 409 — on an order not fitted yet |
 * | —    | `LAB_NAME_TAKEN`        | `labName`      | 409 |
 * | —    | `LAB_REMOVED`           | `labId`        | 409 |
 * | —    | `LAB_DAY_AFTER_TODAY`   | `sentOn`       | 422 |
 * | —    | `LAB_DUE_BEFORE_SENT`   | `dueOn`        | 422 |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { isOpenWork, isPlanClosed } from '../planning/domain/plan-chain.js'
import { getPlan, proceduresOf } from '../planning/planning.repository.js'
import { unitsOf } from './domain/lab-order.js'
import { itemsByOrder } from './get-lab-orders.js'
import { onOpenOrder } from './get-order.js'
import { checkDay, checkDue } from './lab-days.js'
import { insertOrder, insertOrderEvent, insertTrip } from './lab.repository.js'
import { addNewLab, type WhichLab } from './new-lab.js'
import { refuseRemoved } from './remove-lab.js'

/** What the labo asks for one service. Null: not known yet. */
export interface GivenPrice {
  procedureId: string
  priceVnd: number | null
}

export interface SendWorkInput {
  planId: string
  procedureIds: string[]
  lab: WhichLab
  shade: string | null
  instructions: string | null
  sentOn: string
  dueOn: string
  /** For a bridge, the price of one tooth. A service left out has none yet. */
  prices: readonly GivenPrice[]
}

export interface LabDeps {
  tx: Transactor
  clock: Clock
  ids: Ids
  /** Whose work it was. */
  actingUserId: string
  /** The login typing it in. */
  recordedBy: string
}

/** The price given for a service, if there is one. */
export const priceIn = (prices: readonly GivenPrice[], procedureId: string): number | null => prices.find((p) => p.procedureId === procedureId)?.priceVnd ?? null

export function sendWork({ input, tx, clock, ids, actingUserId, recordedBy }: LabDeps & { input: SendWorkInput }): { id: string } {
  return tx.write((t) => {
    const at = clock.now()
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    if (isPlanClosed(plan.status)) throw conflict('PLAN_CLOSED')
    const open = proceduresOf(t, plan.id).filter((p) => isOpenWork(p.status)).map((p) => p.id)
    if (!input.procedureIds.every((id) => open.includes(id))) throw unprocessable('LAB_ITEM_NOT_OPEN', undefined, 'procedureIds')
    if (onOpenOrder(t, plan.id, input.procedureIds)) throw conflict('LAB_ITEM_ALREADY_SENT', undefined, 'procedureIds')
    checkDay(input.sentOn, 'sentOn', { today: clinicDateOf(at) })
    checkDue(input.dueOn, input.sentOn)

    const labId = 'labId' in input.lab ? input.lab.labId
      : addNewLab(t, { name: input.lab.labName, phone: input.lab.labPhone }, 'labName', { id: ids.next(), by: recordedBy, at })
    refuseRemoved(t, labId, 'labId')
    const id = ids.next()
    insertOrder(t, { id, planId: plan.id, labId, shade: input.shade, procedureIds: input.procedureIds })
    insertTrip(t, {
      id: ids.next(), orderId: id, number: 1, reason: 'First', instructions: input.instructions, sentOn: input.sentOn, dueOn: input.dueOn,
      prices: itemsByOrder(t, [id])(id).map((i) => ({ procedureId: i.id, priceVnd: priceIn(input.prices, i.id), units: unitsOf(i, 'First') })),
    })
    insertOrderEvent(t, { id: ids.next(), orderId: id, event: 'Sent', tripNumber: 1, labId, doneBy: actingUserId, recordedBy, at })
    return { id }
  })
}
