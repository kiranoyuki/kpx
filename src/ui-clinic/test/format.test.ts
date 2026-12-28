import { expect, it } from 'vitest'

import { dayOf, todayHere } from '../src/shared/desk/format'

it('a day of another year says which one', () => {
  const year = Number(todayHere().slice(0, 4))
  expect(dayOf(`${String(year)}-09-04`)).toBe('04/09')
  expect(dayOf(`${String(year - 3)}-08-25T02:40:00.000Z`)).toBe(`25/08/${String(year - 3)}`)
  expect(dayOf(`${String(year + 1)}-01-05 09:00`)).toBe(`05/01/${String(year + 1)}`)
})
