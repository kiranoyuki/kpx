/**
 * Inventory rows (slice S15). Stock moves only through `recordMovement`
 * (`record-movement.ts`): a log row, its lot's remainder and the item's
 * on-hand change in the caller's one write (rule 36). Batches are only ever
 * opened empty (rule 35).
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'

export interface ItemRow {
  id: string
  name: string
  unit: string
  category: string
  quantity_on_hand: number
  reorder_threshold: number
  vendor: string | null
  last_restocked_at: string | null
}

export interface LotRow {
  id: string
  inventory_item_id: string
  lot_number: string
  expiry_date: string
  vendor: string | null
  quantity_received: number
  quantity_remaining: number
  unit_cost: number
  received_at: string
}

const items = (tx: Tx) =>
  tx.qb
    .selectFrom('inventory_item as i')
    .leftJoin('vendor as v', 'v.id', 'i.vendor_id')
    .select([
      'i.id', 'i.name', 'i.unit', 'i.category', 'i.quantity_on_hand', 'i.reorder_threshold', 'v.name as vendor',
      'i.last_restocked_at',
    ])

export function listItems(tx: Tx): ItemRow[] {
  return tx.all<ItemRow>(items(tx).orderBy('i.name'))
}

export function getItem(tx: Tx, id: string): ItemRow | undefined {
  return tx.get<ItemRow>(items(tx).where('i.id', '=', id))
}

/** A new item holds nothing until a movement fills it (rule 36). */
export function insertItem(tx: Tx, item: { id: string; name: string; unit: string; category: string; reorderAt: number }): void {
  tx.run(
    tx.qb.insertInto('inventory_item').values({
      id: item.id, name: item.name, unit: item.unit, category: item.category, quantity_on_hand: 0, reorder_threshold: item.reorderAt,
    }),
  )
}

/** What the item is called and when to reorder it; never what is on hand (rule 36). */
export function updateItem(tx: Tx, id: string, item: { name: string; unit: string; category: string; reorderAt: number }): void {
  tx.run(
    tx.qb.updateTable('inventory_item')
      .set({ name: item.name, unit: item.unit, category: item.category, reorder_threshold: item.reorderAt })
      .where('id', '=', id),
  )
}

const lots = (tx: Tx) =>
  tx.qb
    .selectFrom('inventory_batch as b')
    .leftJoin('vendor as v', 'v.id', 'b.vendor_id')
    .select([
      'b.id', 'b.inventory_item_id', 'b.lot_number', 'b.expiry_date', 'v.name as vendor', 'b.quantity_received',
      'b.quantity_remaining', 'b.unit_cost', 'b.received_at',
    ])

export function listLots(tx: Tx): LotRow[] {
  return tx.all<LotRow>(lots(tx).orderBy('b.expiry_date').orderBy('b.id'))
}

export function lotsOfItem(tx: Tx, itemId: string): LotRow[] {
  return tx.all<LotRow>(lots(tx).where('b.inventory_item_id', '=', itemId).orderBy('b.expiry_date').orderBy('b.id'))
}

export function getLot(tx: Tx, id: string): LotRow | undefined {
  return tx.get<LotRow>(lots(tx).where('b.id', '=', id))
}

export function lotNumberTaken(tx: Tx, itemId: string, lotNumber: string): boolean {
  return tx.get(
    tx.qb.selectFrom('inventory_batch').select('id').where('inventory_item_id', '=', itemId).where('lot_number', '=', lotNumber),
  ) !== undefined
}

export function procedureStatus(tx: Tx, id: string): string | undefined {
  return tx.get<{ status: string }>(tx.qb.selectFrom('treatment_procedure').select('status').where('id', '=', id))?.status
}

export interface MaterialRow {
  id: string
  item: string
  unit: string
  lot_number: string
  quantity_delta: number
  logged_by: string
  logged_at: string
  notes: string | null
}

/** What was drawn for a procedure, oldest first. */
export function materialsOf(tx: Tx, procedureId: string): MaterialRow[] {
  return tx.all<MaterialRow>(
    tx.qb
      .selectFrom('inventory_log as l')
      .innerJoin('inventory_item as i', 'i.id', 'l.inventory_item_id')
      .innerJoin('inventory_batch as b', 'b.id', 'l.batch_id')
      .innerJoin('app_user as u', 'u.id', 'l.logged_by')
      .select(['l.id', 'i.name as item', 'i.unit', 'b.lot_number', 'l.quantity_delta', 'u.full_name as logged_by', 'l.logged_at', 'l.notes'])
      .where('l.related_procedure_id', '=', procedureId)
      .where('l.change_type', '=', 'Consumed')
      .orderBy('l.logged_at')
      .orderBy('l.id'),
  )
}

export function vendorExists(tx: Tx, id: string): boolean {
  return tx.get(tx.qb.selectFrom('vendor').select('id').where('id', '=', id)) !== undefined
}

export interface NewBatch {
  id: string
  itemId: string
  lotNumber: string
  expiryDate: string
  vendorId: string | null
  quantityReceived: number
  /** Always 0: a Restocked movement fills it (rule 35). */
  quantityRemaining: number
  unitCost: number
  receivedAt: string
}

/** Rule 35: the one batch writer, and it opens batches empty. */
export function openBatch(tx: Tx, batch: NewBatch): void {
  if (batch.quantityRemaining !== 0) throw unprocessable('BATCH_STARTS_EMPTY', undefined, 'quantityRemaining')
  tx.run(
    tx.qb.insertInto('inventory_batch').values({
      id: batch.id,
      inventory_item_id: batch.itemId,
      lot_number: batch.lotNumber,
      expiry_date: batch.expiryDate,
      vendor_id: batch.vendorId,
      quantity_received: batch.quantityReceived,
      quantity_remaining: 0,
      unit_cost: batch.unitCost,
      received_at: batch.receivedAt,
    }),
  )
}

/** What the item's lots hold between them: what `quantity_on_hand` must equal (rule 38's chain). */
export function sumOfLots(tx: Tx, itemId: string): number {
  const row = tx.get<{ total: number | null }>(
    tx.qb
      .selectFrom('inventory_batch')
      .select((eb) => eb.fn.sum<number>('quantity_remaining').as('total'))
      .where('inventory_item_id', '=', itemId),
  )
  return Number(row?.total ?? 0)
}

export interface NewLog {
  id: string
  itemId: string
  batchId: string
  changeType: 'Consumed' | 'Restocked' | 'Adjusted' | 'Expired'
  delta: number
  after: number
  procedureId: string | null
  by: string
  at: string
  notes: string | null
}

export function insertLog(tx: Tx, log: NewLog): void {
  tx.run(
    tx.qb.insertInto('inventory_log').values({
      id: log.id,
      inventory_item_id: log.itemId,
      batch_id: log.batchId,
      change_type: log.changeType,
      quantity_delta: log.delta,
      quantity_after: log.after,
      related_procedure_id: log.procedureId,
      logged_by: log.by,
      logged_at: log.at,
      notes: log.notes,
    }),
  )
}

/** Rule 36: the lot's remainder and the item's on-hand follow the movement. */
export function applyToStock(tx: Tx, log: NewLog): void {
  tx.run(
    tx.qb
      .updateTable('inventory_batch')
      .set((eb) => ({ quantity_remaining: eb('quantity_remaining', '+', log.delta) }))
      .where('id', '=', log.batchId),
  )
  tx.run(
    tx.qb
      .updateTable('inventory_item')
      .set((eb) => ({
        quantity_on_hand: eb('quantity_on_hand', '+', log.delta),
        ...(log.changeType === 'Restocked' ? { last_restocked_at: log.at } : {}),
      }))
      .where('id', '=', log.itemId),
  )
}
