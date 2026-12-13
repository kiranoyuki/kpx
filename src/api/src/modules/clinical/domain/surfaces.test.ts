/**
 * Rules 16 and 19's predicate, table-driven. The exhaustive agreement with
 * `surface_combination` lives in `surfaces.matches-schema.test.ts`.
 */

import { describe, expect, it } from 'vitest'

import { isCanonicalSurfaceSet, type ValidSurfaces } from './surfaces.js'

const CASES: Array<[ValidSurfaces, string, boolean, string]> = [
  ['MODBL', 'MOD', true, 'a three-surface posterior filling'],
  ['MODBL', 'O', true, 'a single occlusal surface'],
  ['MODBL', 'MODBL', true, 'all five surfaces'],
  ['MODBL', 'DOM', false, 'right letters, wrong order'],
  ['MODBL', 'MDO', false, 'O after D'],
  ['MODBL', 'MM', false, 'a repeated surface'],
  ['MODBL', 'I', false, 'an incisal edge on a molar'],
  ['MODBL', 'MOX', false, 'a letter that is no surface'],
  ['MODBL', '', false, 'empty — a whole-tooth finding is null, never ""'],
  ['MODBL', 'mod', false, 'lowercase is not canonical; the boundary uppercases'],
  ['MIDBL', 'MID', true, 'a three-surface anterior filling'],
  ['MIDBL', 'I', true, 'the incisal edge alone'],
  ['MIDBL', 'O', false, 'an occlusal surface on an incisor'],
  ['MIDBL', 'MOD', false, 'a posterior set on an anterior tooth'],
  ['MIDBL', 'BL', true, 'buccal and lingual'],
  ['MIDBL', 'LB', false, 'lingual before buccal'],
]

describe('isCanonicalSurfaceSet', () => {
  it.each(CASES)('%s · %j → %s (%s)', (valid, combo, expected) => {
    expect(isCanonicalSurfaceSet(valid, combo)).toBe(expected)
  })
})
