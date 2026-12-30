/** The columns `staff-records.ts` looks in are every one the schema has, so a table added later cannot be forgotten. */

import { expect, it } from 'vitest'

import { useManagerApi } from '../../../test/helpers/manager.js'
import { GOES_WITH_THEM, TO_STAFF, TO_USER } from './staff-records.js'

const api = useManagerApi()

it('every column pointing at a staff member is looked in, or goes with them', () => {
  const inSchema = (target: string): string[] =>
    api().rows(
      `SELECT m.name || '.' || f."from" AS c FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND f."table" = ? ORDER BY c`, target,
    ).map((r) => r.c as string).filter((c) => !GOES_WITH_THEM.includes(c))
  const listed = (at: typeof TO_STAFF): string[] => Object.entries(at).flatMap(([table, columns]) => columns.map((c) => `${table}.${c}`)).sort()

  expect(listed(TO_STAFF)).toEqual(inSchema('staff_profile'))
  expect(listed(TO_USER)).toEqual(inSchema('app_user'))
})
