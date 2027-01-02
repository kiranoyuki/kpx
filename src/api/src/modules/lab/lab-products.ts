/**
 * "Bảng giá labo": what one labo makes, and what it asks for it today. An order
 * keeps the words and the price it was sent with, so nothing here touches one.
 * A line taken off is only kept out of sight, so that it can come back in its place.
 *
 * | Rule | Code                     | Field  | Status |
 * |------|--------------------------|--------|--------|
 * | —    | `LAB_PRODUCT_NAME_TAKEN` | `name` | 409 — by another line of this labo |
 */

import type { Transactor, Tx } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { plain } from '../../shared/text.js'
import { insertProduct, labs, openByLab, productsOf, updateProduct, type LabRow, type ProductRow, type ProductWords } from './lab.repository.js'
import type { LabDeps } from './send-work.js'

export interface LabProduct {
  id: string
  name: string
  unit: string | null
  /** Null: not written down yet. */
  priceVnd: number | null
  note: string | null
}

export interface LabPriceList extends LabRow {
  /** Orders still to be dealt with there: while there is one, the labo stays. */
  open: number
  /** In the order they were typed. */
  products: LabProduct[]
}

export function getPriceLists(tx: Transactor): { labs: LabPriceList[] } {
  return tx.read((t) => {
    const products = productsOf(t)
    const open = openByLab(t)
    return {
      labs: labs(t).map((lab) => ({
        ...lab, open: open.get(lab.id) ?? 0,
        products: products.filter((p) => p.lab_id === lab.id).map((p) => ({ id: p.id, name: p.name, unit: p.unit, priceVnd: p.price_vnd, note: p.note })),
      })),
    }
  })
}

const has = (products: readonly ProductRow[], name: string): boolean => products.some((p) => plain(p.name) === plain(name))

/** However it is typed: "rang su titan" is Răng sứ Titan. */
function refuseTaken(t: Tx, labId: string, name: string, self?: string): void {
  if (has(productsOf(t, { labId }).filter((p) => p.id !== self), name)) throw conflict('LAB_PRODUCT_NAME_TAKEN', undefined, 'name')
}
function checkLab(t: Tx, labId: string): void {
  if (!labs(t).some((l) => l.id === labId)) throw notFound('NOT_FOUND')
}
/** A line of a labo that is still on the clinic's list. */
function productIn(t: Tx, id: string, onList: boolean): ProductRow {
  const row = productsOf(t, { id, onList })[0]
  if (row === undefined) throw notFound('NOT_FOUND')
  checkLab(t, row.lab_id)
  return row
}

export function addProduct({ input, tx, clock, ids, recordedBy }: LabDeps & { input: ProductWords & { labId: string } }): { id: string } {
  return tx.write((t) => {
    checkLab(t, input.labId)
    refuseTaken(t, input.labId, input.name)
    const id = ids.next()
    insertProduct(t, { ...input, id, by: recordedBy, at: clock.now() })
    return { id }
  })
}

export function changeProduct({ input: { id, ...words }, tx }: Pick<LabDeps, 'tx'> & { input: ProductWords & { id: string } }): { id: string } {
  return tx.write((t) => {
    refuseTaken(t, productIn(t, id, true).lab_id, words.name, id)
    updateProduct(t, id, { name: words.name, unit: words.unit, price_vnd: words.priceVnd, note: words.note })
    return { id }
  })
}

/** One line, or all that a copy has just brought. */
export function removeProducts({ productIds, tx, clock }: Pick<LabDeps, 'tx' | 'clock'> & { productIds: readonly string[] }): { removed: number } {
  return tx.write((t) => {
    for (const id of productIds) updateProduct(t, productIn(t, id, true).id, { removed_at: clock.now() })
    return { removed: productIds.length }
  })
}

/** "Hoàn tác". */
export function restoreProduct({ id, tx }: Pick<LabDeps, 'tx'> & { id: string }): { id: string } {
  return tx.write((t) => {
    const row = productIn(t, id, false)
    refuseTaken(t, row.lab_id, row.name)
    updateProduct(t, id, { removed_at: null })
    return { id }
  })
}

/** These lines, added to a labo's list. A name it already has keeps its own. */
export function addMissing(t: Tx, labId: string, lines: readonly ProductWords[], { nextId, by, at }: { nextId: () => string; by: string; at: string }): string[] {
  const added: string[] = []
  for (const line of lines) {
    if (has(productsOf(t, { labId }), line.name)) continue
    const id = nextId()
    insertProduct(t, { id, labId, name: line.name, unit: line.unit, priceVnd: line.priceVnd, note: line.note, by, at })
    added.push(id)
  }
  return added
}

/** Another labo's list, added to this one's. */
export function copyProducts({ input: { labId, fromLabId }, tx, clock, ids, recordedBy }: LabDeps & { input: { labId: string; fromLabId: string } }): { added: string[] } {
  return tx.write((t) => {
    checkLab(t, labId)
    checkLab(t, fromLabId)
    const lines = productsOf(t, { labId: fromLabId }).map((p) => ({ name: p.name, unit: p.unit, priceVnd: p.price_vnd, note: p.note }))
    return { added: addMissing(t, labId, lines, { nextId: () => ids.next(), by: recordedBy, at: clock.now() }) }
  })
}
