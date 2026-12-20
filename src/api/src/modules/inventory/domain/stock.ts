/**
 * Stock rules as pure functions (slice S15): which lot is next, which is
 * expired, which item needs reordering. The use cases decide with these; the
 * reads show the same answers, so the screen and the refusal never disagree.
 *
 * Dates are clinic calendar dates (`YYYY-MM-DD`). A lot is usable through
 * the whole of its expiry date and expired from the day after (rule 40:
 * `expiry_date < today`).
 */

export interface LotFacts {
  id: string
  expiryDate: string
  receivedAt: string
  remaining: number
}

export type LotState = 'Ok' | 'ExpiringSoon' | 'Expired'
export type StockState = 'Ok' | 'Low' | 'Out'

/** "Expiring soon" is the last thirty days of a lot's life (`v_pick_order`). */
export const EXPIRING_SOON_DAYS = 30

const dayNumber = (date: string): number => {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d) / 86_400_000
}

export function lotState(expiryDate: string, today: string): LotState {
  const left = dayNumber(expiryDate) - dayNumber(today)
  if (left < 0) return 'Expired'
  return left <= EXPIRING_SOON_DAYS ? 'ExpiringSoon' : 'Ok'
}

/** Rule 40: a lot past its date is written off, never used. */
export const isExpired = (lot: Pick<LotFacts, 'expiryDate'>, today: string): boolean => lotState(lot.expiryDate, today) === 'Expired'

/**
 * FEFO pick order: usable lots with stock, earliest expiry first, then the
 * earlier delivery, then the id — so the order is total and never a tie.
 */
export function pickOrder<L extends LotFacts>(lots: readonly L[], today: string): L[] {
  return lots
    .filter((l) => l.remaining > 0 && !isExpired(l, today))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id))
}

/**
 * Rule 39: the usable lot of the same item that must be opened before
 * `chosen` — one with stock that expires strictly earlier — or undefined.
 */
export function fefoBlocker<L extends LotFacts>(chosen: L, lots: readonly L[], today: string): L | undefined {
  return pickOrder(lots, today).find((l) => l.id !== chosen.id && l.expiryDate < chosen.expiryDate)
}

/** `v_low_stock`: at or under the reorder threshold is low; nothing on hand is out. */
export function stockState(onHand: number, reorderAt: number): StockState {
  if (onHand <= 0) return 'Out'
  return onHand <= reorderAt ? 'Low' : 'Ok'
}
