/**
 * `isCanonicalSurfaceSet` must accept exactly the rows of `surface_combination`
 * (module 5's lookup table, 62 rows) and nothing else. Every string of up to
 * five letters drawn from `MOIDBL` is tried against both — 9,330 candidates
 * per tooth type — so a disagreement anywhere is a failing row here rather
 * than a finding the database would have refused.
 *
 * Like `money.matches-schema.test.ts`, this is a domain test that opens a
 * database on purpose: the claim is about the schema, and only the schema can
 * settle it.
 */

import { afterAll, describe, expect, it } from 'vitest'

import { createTestDatabase } from '../../../../test/helpers/db.js'
import { isCanonicalSurfaceSet, VALID_SURFACE_SETS } from './surfaces.js'

const db = createTestDatabase({ seed: false })
afterAll(() => db.close())

const rows = db.sqlite.prepare('SELECT valid_surfaces, combo FROM surface_combination').all() as Array<{
  valid_surfaces: string
  combo: string
}>

function candidates(): string[] {
  const letters = 'MOIDBL'
  const out: string[] = []
  const grow = (prefix: string): void => {
    if (prefix.length > 0) out.push(prefix)
    if (prefix.length === 5) return
    for (const letter of letters) grow(prefix + letter)
  }
  grow('')
  return out
}

describe('surfaces agree with surface_combination', () => {
  it('the table has 31 combinations per tooth type', () => {
    expect(rows).toHaveLength(62)
  })

  it.each(VALID_SURFACE_SETS)('%s: the predicate accepts exactly the table rows', (valid) => {
    const inTable = new Set(rows.filter((r) => r.valid_surfaces === valid).map((r) => r.combo))
    const accepted = new Set(candidates().filter((combo) => isCanonicalSurfaceSet(valid, combo)))

    expect([...accepted].sort()).toEqual([...inTable].sort())
  })
})
