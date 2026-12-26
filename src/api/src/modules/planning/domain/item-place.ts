/**
 * Where an item is done and how many there are, for services that are not done
 * on chosen teeth. A jaw or a sextant has to be named, or nobody can tell from
 * the plan which one was meant.
 */

export const JAWS = ['Upper', 'Lower'] as const
export const SEXTANTS = ['Sextant1', 'Sextant2', 'Sextant3', 'Sextant4', 'Sextant5', 'Sextant6'] as const
export const AREAS = [...JAWS, ...SEXTANTS] as const
export type Area = (typeof AREAS)[number]

/** The places a service of this scope can be done; none for one done on teeth, on the whole mouth, or in pieces. */
export const areasOf = (toothScope: string): readonly Area[] =>
  toothScope === 'Arch' ? JAWS : toothScope === 'Sextant' ? SEXTANTS : toothScope === 'Area' ? AREAS : []

export type PlaceRefusal = { code: 'PROC_AREA_REQUIRED' | 'PROC_AREA_INVALID'; field: 'area' } | { code: 'PROC_QUANTITY_INVALID'; field: 'quantity' }

export function placeRefusal(toothScope: string, { area, quantity }: { area: Area | null; quantity: number }): PlaceRefusal | null {
  const areas = areasOf(toothScope)
  if (area === null && areas.length > 0) return { code: 'PROC_AREA_REQUIRED', field: 'area' }
  if (area !== null && !areas.includes(area)) return { code: 'PROC_AREA_INVALID', field: 'area' }
  if (quantity !== 1 && toothScope !== 'Quantity') return { code: 'PROC_QUANTITY_INVALID', field: 'quantity' }
  return null
}
