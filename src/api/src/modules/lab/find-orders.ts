/** The page "Labo": the orders still open, or those that are done, one page at a time. */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { phoneHas } from '../../shared/phone.js'
import { plain } from '../../shared/text.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { vietnameseName } from '../services/domain/names.js'
import { toLabOrders, type LabOrder } from './get-lab-orders.js'
import { itemsIn, openCounts, ordersWhere, type OrderRow } from './lab.repository.js'

export const DONE_PER_PAGE = 20

export interface FindOrdersInput {
  show: 'open' | 'done'
  /** Part of a patient's name or phone, a service or a plan's name, without accents. Blank finds every order. */
  search: string
  labId: string | null
  page: number
}

export interface LabOrderList {
  /** Open: all of them, the day the labo named first. Done: the last one done first. */
  orders: LabOrder[]
  page: number
  perPage: number
  /** Orders found in what is shown, on every page. */
  total: number
  /** Orders found in each. */
  counts: { open: number; done: number }
  /** Whatever is searched for: how many are open, and how many of those are late. */
  open: number
  late: number
}

export function findOrders(tx: Transactor, clock: Clock, { show, search, labId, page: asked }: FindOrdersInput): LabOrderList {
  return tx.read((t) => {
    const today = clinicDateOf(clock.now())
    const found = (open: boolean) => matching(t, ordersWhere(t, { open, ...(labId === null ? {} : { labId }) }), search)
    const sides = { open: found(true), done: found(false) }
    const doneAt = (o: OrderRow): string => (o.cancelled_at === null ? (o.fitted_on ?? '') : clinicDateOf(instantOfStored(o.cancelled_at)))
    const done = sides.done.sort((a, b) => doneAt(b).localeCompare(doneAt(a)))
    const page = show === 'open' ? 1 : Math.min(asked, Math.max(1, Math.ceil(done.length / DONE_PER_PAGE)))
    const due = (o: LabOrder): string => o.trips.at(-1)?.dueOn ?? ''
    return {
      orders: show === 'open' ? toLabOrders(t, sides.open, today).sort((a, b) => due(a).localeCompare(due(b))) : toLabOrders(t, done.slice((page - 1) * DONE_PER_PAGE, page * DONE_PER_PAGE), today),
      page, perPage: DONE_PER_PAGE, total: sides[show].length, counts: { open: sides.open.length, done: done.length }, ...openCounts(t, today),
    }
  })
}

function matching(t: Tx, rows: OrderRow[], search: string): OrderRow[] {
  const wanted = plain(search)
  if (wanted === '') return rows
  const items = itemsIn(t, rows.map((r) => r.id))
  const has = (text: string | null): boolean => text !== null && plain(text).includes(wanted)
  return rows.filter((r) => has(r.patient) || has(r.plan) || phoneHas(r.phone, search)
    || items.some((i) => i.lab_order_id === r.id && (has(i.service) || has(vietnameseName(i.service_description)))))
}
