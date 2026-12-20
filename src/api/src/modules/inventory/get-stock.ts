/**
 * The stock list (slice S15): every item with what is on hand against its
 * reorder threshold, and its lots in FEFO pick order with how close each is
 * to expiry — all judged on the clinic's today from the injected clock, not
 * the database's `date('now')`. Expired lots that still hold stock are the
 * write-off list. A projection; it changes nothing.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { clinicDateOf } from '../../shared/time.js'
import { lotState, pickOrder, stockState, type LotState, type StockState } from './domain/stock.js'
import { listItems, listLots, type LotRow } from './inventory.repository.js'

export interface StockLot {
  id: string
  lotNumber: string
  expiryDate: string
  received: string
  remaining: number
  quantityReceived: number
  unitCostVnd: number
  vendor: string | null
  state: LotState
  /** The lot FEFO opens next for this item (rule 39). */
  pickNext: boolean
}

export interface StockItem {
  id: string
  name: string
  unit: string
  category: string
  onHand: number
  reorderAt: number
  state: StockState
  vendor: string | null
  lastRestocked: string | null
  /** Lots still holding stock, earliest expiry first. */
  lots: StockLot[]
}

export interface Stock {
  today: string
  items: StockItem[]
}

const facts = (l: LotRow) => ({ id: l.id, expiryDate: l.expiry_date, receivedAt: canonicalStamp(l.received_at), remaining: Number(l.quantity_remaining) })

export function getStock(tx: Transactor, clock: Clock): Stock {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    const byItem = new Map<string, LotRow[]>()
    for (const lot of listLots(t)) byItem.set(lot.inventory_item_id, [...(byItem.get(lot.inventory_item_id) ?? []), lot])
    return {
      today,
      items: listItems(t).map((item) => {
        const held = (byItem.get(item.id) ?? []).filter((l) => Number(l.quantity_remaining) > 0)
        const next = pickOrder(held.map(facts), today)[0]?.id
        const onHand = Number(item.quantity_on_hand)
        const reorderAt = Number(item.reorder_threshold)
        return {
          id: item.id,
          name: item.name,
          unit: item.unit,
          category: item.category,
          onHand,
          reorderAt,
          state: stockState(onHand, reorderAt),
          vendor: item.vendor,
          lastRestocked: item.last_restocked_at === null ? null : canonicalStamp(item.last_restocked_at),
          lots: held.map((l) => ({
            id: l.id,
            lotNumber: l.lot_number,
            expiryDate: l.expiry_date,
            received: canonicalStamp(l.received_at),
            remaining: Number(l.quantity_remaining),
            quantityReceived: Number(l.quantity_received),
            unitCostVnd: Number(l.unit_cost),
            vendor: l.vendor,
            state: lotState(l.expiry_date, today),
            pickNext: l.id === next,
          })),
        }
      }),
    }
  })
}
