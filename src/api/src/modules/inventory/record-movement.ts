/**
 * The one way stock moves (slice S15), inside the caller's write. The
 * database used to do this in triggers; the API owns it now
 * (`rule-catalogue.md`), so every receive, consumption and write-off goes
 * through here and nowhere else.
 *
 * | Rule | Code                    | Field         | Status |
 * |------|-------------------------|---------------|--------|
 * | 37   | `LOG_BATCH_WRONG_ITEM`  | `batchId`     | 422    |
 * | 38   | `LOG_QUANTITY_CHAIN`    | —             | 409    |
 * | 41   | `PROCEDURE_NOT_STARTED` | `procedureId` | 422    |
 * | —    | `STOCK_INSUFFICIENT`    | `quantity`    | 422    |
 * | 36   | derived: the lot's remainder and the item's on-hand move with the log |
 *
 * Rule 38 says a log's `quantity_after` is the on-hand before it plus its
 * delta. The API computes the snapshot, so it cannot be mistyped; what can go
 * wrong is the on-hand having drifted from what the lots hold. Then any
 * snapshot would be a lie, so the movement is refused rather than written.
 *
 * Rule 41 lives here, not in one command, so no movement can name a
 * procedure that has not started. Rule 42 guards changing that link later;
 * nothing changes a movement after it is written (no code updates
 * `inventory_log`, and the test proves it), so the link is set once, here.
 */

import type { Tx } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { applyToStock, getItem, getLot, insertLog, procedureStatus, sumOfLots, type NewLog } from './inventory.repository.js'

/** Rules 41/42: a procedure has started once it is Scheduled; before that it cannot have used anything. */
export const STARTED: ReadonlySet<string> = new Set(['Scheduled', 'InProgress', 'Completed'])

export interface Movement {
  id: string
  itemId: string
  batchId: string
  changeType: NewLog['changeType']
  /** Signed: + in, − out. */
  delta: number
  procedureId: string | null
  by: string
  at: string
  notes: string | null
}

/** Returns the snapshot written: the item's on-hand after the movement. */
export function recordMovement(t: Tx, m: Movement): { quantityAfter: number } {
  const item = getItem(t, m.itemId)
  if (item === undefined) throw notFound('NOT_FOUND')
  const lot = getLot(t, m.batchId)
  if (lot === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'batchId')
  // Rule 37.
  if (lot.inventory_item_id !== m.itemId) throw unprocessable('LOG_BATCH_WRONG_ITEM', undefined, 'batchId')
  // Rule 38: the chain the snapshot extends must hold before it is extended.
  const onHand = Number(item.quantity_on_hand)
  if (onHand !== sumOfLots(t, m.itemId)) throw conflict('LOG_QUANTITY_CHAIN')
  if (m.procedureId !== null) {
    const status = procedureStatus(t, m.procedureId)
    if (status === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'procedureId')
    // Rule 41.
    if (!STARTED.has(status)) throw unprocessable('PROCEDURE_NOT_STARTED', undefined, 'procedureId')
  }
  if (Number(lot.quantity_remaining) + m.delta < 0) throw unprocessable('STOCK_INSUFFICIENT', undefined, 'quantity')

  const log: NewLog = { ...m, after: onHand + m.delta }
  insertLog(t, log)
  applyToStock(t, log)
  return { quantityAfter: log.after }
}
