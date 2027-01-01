/**
 * Canonical tooth surfaces — rules 16 and 19, as a pure predicate.
 *
 * A surface set is written in the tooth's own canonical order, M · O/I · D ·
 * B · L, so a three-surface filling is always `MOD` and never `DOM`: one
 * spelling per set, so findings and procedures can be compared and counted.
 * Anterior teeth have an incisal edge (`MIDBL`), posterior teeth an occlusal
 * surface (`MODBL`).
 *
 * The schema states the same thing as a lookup table, `surface_combination`
 * (62 rows). `surfaces.matches-schema.test.ts` proves this function accepts
 * exactly those rows and nothing else, so the use cases need no query to ask.
 *
 * No database, no clock: the caller passes what it read.
 */

export const VALID_SURFACE_SETS = ['MIDBL', 'MODBL'] as const

export type ValidSurfaces = (typeof VALID_SURFACE_SETS)[number]

/**
 * Whether `combo` is a non-empty subset of `valid`, written in `valid`'s order
 * with no letter repeated. `MOD` on a molar is; `DOM`, `MM`, `I` on a molar
 * and `O` on an incisor are not.
 */
export function isCanonicalSurfaceSet(valid: ValidSurfaces, combo: string): boolean {
  if (combo.length === 0) return false
  let previous = -1
  for (const letter of combo) {
    const at = valid.indexOf(letter)
    if (at <= previous) return false
    previous = at
  }
  return true
}

/** Every surface in any of these, once each and in the tooth's own order; null when there is none. */
export function allSurfaces(valid: ValidSurfaces, combos: ReadonlyArray<string | null>): string | null {
  const all = [...valid].filter((s) => combos.some((combo) => combo?.includes(s))).join('')
  return all === '' ? null : all
}
