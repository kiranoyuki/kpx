/** What a procedure drew from stock (slice S15), oldest first: the chairside record of material used. */

import type { Transactor } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { materialsOf } from './inventory.repository.js'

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

export function getMaterials(tx: Transactor, procedureId: string): { procedureId: string; materials: MaterialUsed[] } {
  return tx.read((t) => ({
    procedureId,
    materials: materialsOf(t, procedureId).map((m) => ({
      id: m.id, item: m.item, unit: m.unit, lotNumber: m.lot_number, quantity: -Number(m.quantity_delta), by: m.logged_by,
      at: canonicalStamp(m.logged_at), notes: m.notes,
    })),
  }))
}
