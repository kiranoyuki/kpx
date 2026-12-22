/**
 * Receive a delivery (slice S15): a new lot of an item, filled by one
 * Restocked movement in the same write.
 *
 * | Rule | Code                    | Field        | Status |
 * |------|-------------------------|--------------|--------|
 * | 35   | `BATCH_STARTS_EMPTY`    | —            | (structural: `openBatch` opens it empty, the movement fills it) |
 * | 36   | derived                 |              | the lot's remainder and the item's on-hand rise by the quantity |
 * | —    | `BATCH_ALREADY_EXPIRED` | `expiryDate` | 422 — `ck_batch_not_born_expired` |
 * | —    | `BATCH_LOT_DUPLICATE`   | `lotNumber`  | 409 — one row per lot printed on the box |
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import { getItem, lotNumberTaken, openBatch, vendorExists } from './inventory.repository.js'
import { recordMovement } from './record-movement.js'

export interface ReceiveStockInput {
  itemId: string
  lotNumber: string
  /** Clinic calendar date, `YYYY-MM-DD`. */
  expiryDate: string
  quantity: number
  /** Whole đồng per unit. */
  unitCostVnd: number
  vendorId: string | null
  notes: string | null
}

export function receiveStock({ input, tx, clock, ids, actingUserId }: {
  input: ReceiveStockInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { batchId: string; logId: string; onHand: number } {
  return tx.write((t) => {
    if (getItem(t, input.itemId) === undefined) throw notFound('NOT_FOUND')
    return receiveLot(t, { input, at: clock.now(), ids, by: actingUserId })
  })
}

/** The lot and its movement, inside the caller's write; `within` is where the lot sits in the caller's body. */
export function receiveLot(t: Tx, { input, at, ids, by, within = '' }: {
  input: ReceiveStockInput
  at: Instant
  ids: Ids
  by: string
  within?: string
}): { batchId: string; logId: string; onHand: number } {
  if (input.vendorId !== null && !vendorExists(t, input.vendorId)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `${within}vendorId`)
  if (input.expiryDate <= clinicDateOf(at)) throw unprocessable('BATCH_ALREADY_EXPIRED', undefined, `${within}expiryDate`)
  if (lotNumberTaken(t, input.itemId, input.lotNumber)) throw conflict('BATCH_LOT_DUPLICATE', undefined, `${within}lotNumber`)

  const batchId = ids.next()
  openBatch(t, {
    id: batchId, itemId: input.itemId, lotNumber: input.lotNumber, expiryDate: input.expiryDate, vendorId: input.vendorId,
    quantityReceived: input.quantity, quantityRemaining: 0, unitCost: input.unitCostVnd, receivedAt: at,
  })
  const logId = ids.next()
  const { quantityAfter } = recordMovement(t, {
    id: logId, itemId: input.itemId, batchId, changeType: 'Restocked', delta: input.quantity, procedureId: null,
    by, at, notes: input.notes,
  })
  return { batchId, logId, onHand: quantityAfter }
}
