/** The inventory API (slice S15): the stock list, receiving, drawing at the chair, writing off. */

import { apiFetch, jsonBody } from '../../shared/api/client'

export type LotState = 'Ok' | 'ExpiringSoon' | 'Expired'
export type StockState = 'Ok' | 'Low' | 'Out'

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
  /** The lot FEFO opens next for this item. */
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
  lots: StockLot[]
}

export interface MaterialUsed {
  id: string
  item: string
  unit: string
  lotNumber: string
  quantity: number
  by: string
  at: string
  notes: string | null
}

const enc = encodeURIComponent

export const inventoryApi = {
  stock: () => apiFetch<{ today: string; items: StockItem[] }>('/api/clinic/inventory'),
  receive: (itemId: string, body: { lotNumber: string; expiryDate: string; quantity: number; unitCostVnd: number; notes: string | null }) =>
    apiFetch<{ batchId: string; onHand: number }>(`/api/clinic/inventory-items/${enc(itemId)}/batches`, jsonBody(body)),
  consume: (itemId: string, body: { batchId: string | null; quantity: number; procedureId: string | null; notes: string | null }) =>
    apiFetch<{ lotNumber: string; onHand: number }>(`/api/clinic/inventory-items/${enc(itemId)}/consumptions`, jsonBody(body)),
  writeOff: (batchId: string) =>
    apiFetch<{ writtenOff: number; onHand: number }>(`/api/clinic/inventory-batches/${enc(batchId)}/write-off`, jsonBody({})),
  materials: (procedureId: string) =>
    apiFetch<{ materials: MaterialUsed[] }>(`/api/clinic/procedures/${enc(procedureId)}/materials`),
}

export const STOCK_COLOR: Record<StockState, string> = { Ok: 'green', Low: 'orange', Out: 'red' }
export const LOT_COLOR: Record<LotState, string> = { Ok: 'default', ExpiringSoon: 'gold', Expired: 'red' }
