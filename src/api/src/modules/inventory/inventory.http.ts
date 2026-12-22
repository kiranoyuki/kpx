/** HTTP shapes for inventory (slice S15): Zod in, plain values out. Quantities are whole units; money is whole đồng. */

import { z } from 'zod'

import { optionalId, optionalText } from '../../platform/http/fields.js'
import { ITEM_CATEGORIES, type AddItemInput } from './add-item.js'
import type { ConsumeStockInput } from './consume-stock.js'
import type { ReceiveStockInput } from './receive-stock.js'

const calendarDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')

export const receiveStockBody = z.object({
  lotNumber: z.string().trim().min(1).max(60),
  expiryDate: calendarDate,
  quantity: z.number().int().positive(),
  unitCostVnd: z.number().int().nonnegative(),
  vendorId: optionalId,
  notes: optionalText(500),
})

/** Changing an item sends all of it: a missing field is refused, never reset. */
export const changeItemBody = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(30),
  category: z.enum(ITEM_CATEGORIES),
  reorderAt: z.number().int().nonnegative(),
})

export const addItemBody = changeItemBody.extend({
  category: z.enum(ITEM_CATEGORIES).default('Consumable'),
  reorderAt: z.number().int().nonnegative().default(0),
  firstLot: receiveStockBody.nullish(),
})

export const consumeStockBody = z.object({
  batchId: optionalId,
  quantity: z.number().int().positive(),
  procedureId: optionalId,
  notes: optionalText(500),
})

export const toConsumeStockInput = (itemId: string, b: z.infer<typeof consumeStockBody>): ConsumeStockInput => ({
  itemId,
  batchId: b.batchId ?? null,
  quantity: b.quantity,
  procedureId: b.procedureId ?? null,
  notes: b.notes ?? null,
})

export const writeOffBody = z.object({ notes: optionalText(500) })

const lotOf = (b: z.infer<typeof receiveStockBody>): Omit<ReceiveStockInput, 'itemId'> => ({
  lotNumber: b.lotNumber,
  expiryDate: b.expiryDate,
  quantity: b.quantity,
  unitCostVnd: b.unitCostVnd,
  vendorId: b.vendorId ?? null,
  notes: b.notes ?? null,
})

export const toReceiveStockInput = (itemId: string, b: z.infer<typeof receiveStockBody>): ReceiveStockInput => ({ itemId, ...lotOf(b) })

export const toAddItemInput = ({ firstLot, ...b }: z.infer<typeof addItemBody>): AddItemInput => ({
  ...b, firstLot: firstLot === null || firstLot === undefined ? null : lotOf(firstLot),
})
