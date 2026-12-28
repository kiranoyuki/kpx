import { describe, expect, it } from 'vitest'

import { toLocalDate, type LocalDate } from '../../../shared/time.js'
import { timeAway } from './time-away.js'

const days = (...list: string[]): LocalDate[] => list.map(toLocalDate)
const EXAM = toLocalDate('2026-12-05')

describe('timeAway', () => {
  it.each([
    ['never back', [], null],
    ['a day short of a year', ['2027-12-04'], null],
    ['a year to the day', ['2027-12-05'], { years: 1, lastHere: '2026-12-05' }],
    ['three years less a day', ['2029-12-04'], { years: 2, lastHere: '2026-12-05' }],
    ['here every few months, however old the exam', ['2027-06-01', '2028-03-01', '2028-12-20', '2029-10-01'], null],
    ['counted from the last time here, not the exam', ['2027-06-01', '2029-07-01'], { years: 2, lastHere: '2027-06-01' }],
    ['still so at the visit after', ['2029-12-05', '2029-12-12'], { years: 3, lastHere: '2026-12-05' }],
    ['the longest of two', ['2028-01-05', '2031-02-05', '2032-03-01'], { years: 3, lastHere: '2028-01-05' }],
    ['visits before the exam say nothing', ['2020-01-01', '2026-12-05'], null],
  ])('%s', (_, here, away) => {
    expect(timeAway(EXAM, days(...here))).toEqual(away)
    expect(timeAway(EXAM, days(...here).reverse())).toEqual(away)
  })
})
