/**
 * Write off an expired lot (slice S15): one Expired movement takes out
 * everything it still holds. This is what rule 40's refusal points to — an
 * expired lot leaves the shelf this way, never through a patient.
 *
 * | Code              | Field | Status | Why |
 * |-------------------|-------|--------|-----|
 * | `LOT_NOT_EXPIRED` | —     | 409    | usable stock is consumed, not written off as expired |
 * | `LOT_EMPTY`       | —     | 409    | nothing left to write off |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { isExpired } from './domain/stock.js'
import { getLot } from './inventory.repository.js'
import { recordMovement } from './record-movement.js'

export function writeOffLot({ batchId, notes, tx, clock, ids, actingUserId }: {
  batchId: string
  notes: string | null
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { logId: string; writtenOff: number; onHand: number } {
  const at = clock.now()
  const today = clinicDateOf(at)
  return tx.write((t) => {
    const lot = getLot(t, batchId)
    if (lot === undefined) throw notFound('NOT_FOUND')
    if (!isExpired({ expiryDate: lot.expiry_date }, today)) throw conflict('LOT_NOT_EXPIRED')
    const remaining = Number(lot.quantity_remaining)
    if (remaining <= 0) throw conflict('LOT_EMPTY')
    const logId = ids.next()
    const { quantityAfter } = recordMovement(t, {
      id: logId, itemId: lot.inventory_item_id, batchId, changeType: 'Expired', delta: -remaining, procedureId: null,
      by: actingUserId, at, notes: notes ?? `Lot ${lot.lot_number} past expiry ${lot.expiry_date}.`,
    })
    return { logId, writtenOff: remaining, onHand: quantityAfter }
  })
}
