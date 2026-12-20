/**
 * Draw material at the chair (slice S15): one movement out of one lot,
 * linked to the procedure it was used on.
 *
 * | Rule | Code                    | Field         | Status |
 * |------|-------------------------|---------------|--------|
 * | 37   | `LOG_BATCH_WRONG_ITEM`  | `batchId`     | 422    |
 * | 39   | `FEFO_OLDER_LOT_OPEN`   | `batchId`     | 409    |
 * | 40   | `LOT_EXPIRED`           | `batchId`     | 409    |
 * | 41   | `PROCEDURE_NOT_STARTED` | `procedureId` | 422    |
 * | —    | `NO_USABLE_LOT`         | `batchId`     | 409    |
 * | —    | `STOCK_INSUFFICIENT`    | `quantity`    | 422    |
 *
 * With no lot named, FEFO picks one: the usable lot that expires first. A
 * lot named by hand must be that one (39), and must not be past its date
 * (40) — an expired lot is written off (`write-off-lot.ts`), never used.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { fefoBlocker, isExpired, pickOrder } from './domain/stock.js'
import { getItem, getLot, lotsOfItem, type LotRow } from './inventory.repository.js'
import { recordMovement } from './record-movement.js'

export interface ConsumeStockInput {
  itemId: string
  /** Null: FEFO picks. */
  batchId: string | null
  quantity: number
  procedureId: string | null
  notes: string | null
}

const facts = (l: LotRow) => ({ id: l.id, expiryDate: l.expiry_date, receivedAt: canonicalStamp(l.received_at), remaining: Number(l.quantity_remaining) })

export function consumeStock({ input, tx, clock, ids, actingUserId }: {
  input: ConsumeStockInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { logId: string; batchId: string; lotNumber: string; onHand: number } {
  const at = clock.now()
  const today = clinicDateOf(at)
  return tx.write((t) => {
    if (getItem(t, input.itemId) === undefined) throw notFound('NOT_FOUND')
    const lots = lotsOfItem(t, input.itemId).map(facts)

    let batchId: string
    if (input.batchId === null) {
      const next = pickOrder(lots, today)[0]
      if (next === undefined) throw conflict('NO_USABLE_LOT', undefined, 'batchId')
      batchId = next.id
    } else {
      const chosen = getLot(t, input.batchId)
      if (chosen === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'batchId')
      // Rule 37, before the lot is compared with the item's others.
      if (chosen.inventory_item_id !== input.itemId) throw unprocessable('LOG_BATCH_WRONG_ITEM', undefined, 'batchId')
      // Rule 39.
      if (fefoBlocker(facts(chosen), lots, today) !== undefined) throw conflict('FEFO_OLDER_LOT_OPEN', undefined, 'batchId')
      // Rule 40.
      if (isExpired(facts(chosen), today)) throw conflict('LOT_EXPIRED', undefined, 'batchId')
      batchId = chosen.id
    }

    const logId = ids.next()
    const { quantityAfter } = recordMovement(t, {
      id: logId, itemId: input.itemId, batchId, changeType: 'Consumed', delta: -input.quantity, procedureId: input.procedureId,
      by: actingUserId, at, notes: input.notes,
    })
    return { logId, batchId, lotNumber: getLot(t, batchId)?.lot_number ?? '', onHand: quantityAfter }
  })
}
