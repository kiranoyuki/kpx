/**
 * Add an item to the stock list ("Thêm vật tư"), with its first delivery when
 * there is one. The item starts at nothing on hand; only the lot's Restocked
 * movement raises it (rules 35, 36). Item, lot and movement are one `write()`.
 *
 * | Rule | Code                    | Field                 | Status |
 * |------|-------------------------|-----------------------|--------|
 * | —    | `ITEM_NAME_TAKEN`       | `name`                | 409 — one row per item, however it is typed |
 * | —    | `BATCH_ALREADY_EXPIRED` | `firstLot.expiryDate` | 422 |
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { insertItem, listItems } from './inventory.repository.js'
import { receiveLot, type ReceiveStockInput } from './receive-stock.js'

export const ITEM_CATEGORIES = ['Consumable', 'Medication', 'Lab'] as const

export interface ItemDetails {
  name: string
  unit: string
  category: (typeof ITEM_CATEGORIES)[number]
  /** At this many or fewer, the item is on the reorder list. */
  reorderAt: number
}

export interface AddItemInput extends ItemDetails {
  firstLot: Omit<ReceiveStockInput, 'itemId'> | null
}

/** "composite  a2" is Composite A2. */
const sameName = (name: string): string => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi')

/** Another item already goes by this name; `self` is the one being changed. */
export const itemNameTaken = (t: Tx, name: string, self?: string): boolean =>
  listItems(t).some((i) => i.id !== self && sameName(i.name) === sameName(name))

export function addItem({ input, tx, clock, ids, actingUserId }: {
  input: AddItemInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { id: string; onHand: number } {
  return tx.write((t) => {
    if (itemNameTaken(t, input.name)) throw conflict('ITEM_NAME_TAKEN', undefined, 'name')
    const id = ids.next()
    insertItem(t, { id, name: input.name, unit: input.unit, category: input.category, reorderAt: input.reorderAt })
    if (input.firstLot === null) return { id, onHand: 0 }
    const { onHand } = receiveLot(t, { input: { ...input.firstLot, itemId: id }, at: clock.now(), ids, by: actingUserId, within: 'firstLot.' })
    return { id, onHand }
  })
}
