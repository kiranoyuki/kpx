/**
 * Change an item's name, unit, kind or minimum ("Sửa"). Its lots, what is on
 * hand and its movements are not touched: quantities change only through a
 * movement (rule 36). Past entries follow the item, so they read with the new
 * name and unit, and the numbers stay as they were counted.
 *
 * | Rule | Code              | Field  | Status |
 * |------|-------------------|--------|--------|
 * | —    | `ITEM_NAME_TAKEN` | `name` | 409 — by another item; retyping its own name is fine |
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { itemNameTaken, type ItemDetails } from './add-item.js'
import { getItem, updateItem } from './inventory.repository.js'

export function changeItem({ itemId, input, tx }: { itemId: string; input: ItemDetails; tx: Transactor }): { id: string } {
  return tx.write((t) => {
    if (getItem(t, itemId) === undefined) throw notFound('NOT_FOUND')
    if (itemNameTaken(t, input.name, itemId)) throw conflict('ITEM_NAME_TAKEN', undefined, 'name')
    updateItem(t, itemId, input)
    return { id: itemId }
  })
}
