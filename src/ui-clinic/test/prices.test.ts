import { describe, expect, it } from 'vitest'

import { ALL, caretIn, countOf, digitsOf, looksShort, sameNames, shownOf, vatInside, waitingOf, type PricedService } from '../src/features/prices/prices'

const service = (id: string, name: string, group: string, unitPriceVnd: number | null = null): PricedService =>
  ({ id, code: id.toUpperCase(), name, group, toothScope: 'SingleTooth', vatRate: 10, unitPriceVnd, next: null, hasHistory: unitPriceVnd !== null, isActive: true })

const LIST = [
  service('dv00190', 'Hàm tháo lắp điều trị', 'Orthodontic'),
  service('dv00062', 'Trám răng sữa', 'Filling', 300_000),
  service('dv00049', 'Lấy vôi răng', 'Perio', 250_000),
  service('dv00191', 'Hàm tháo lắp điều trị ', 'Orthodontic'),
]
const GROUPS = ['Perio', 'Filling', 'Orthodontic']
const shown = (at: Partial<Parameters<typeof shownOf>[2]>) => shownOf(LIST, GROUPS, { group: ALL, show: 'all', typed: '', ...at }).map((s) => s.id)

describe('what the page shows', () => {
  it('goes in the order of the groups, one group at a time or all', () => {
    expect(shown({})).toEqual(['dv00049', 'dv00062', 'dv00190', 'dv00191'])
    expect(shown({ group: 'Filling' })).toEqual(['dv00062'])
  })

  it('a search needs no accents, takes every word, and goes through every group', () => {
    expect(shown({ typed: 'rang tram', group: 'Perio' })).toEqual(['dv00062'])
    expect(shown({ typed: 'dv00049' })).toEqual(['dv00049'])
    expect(shown({ typed: 'mài' })).toEqual([])
  })

  it('and by whether there is a price', () => {
    expect(shown({ show: 'none' })).toEqual(['dv00190', 'dv00191'])
    expect(shown({ show: 'has', group: 'Perio' })).toEqual(['dv00049'])
    expect(countOf(LIST)).toEqual({ all: 4, none: 2, has: 2 })
  })

  it('names the others with the same name', () => {
    expect([...sameNames(LIST)]).toEqual([['dv00190', 'DV00191'], ['dv00191', 'DV00190']])
  })
})

describe('what is typed', () => {
  it('waits only when it changes a price, on a service that is listed', () => {
    expect(waitingOf({ dv00062: 300_000, dv00049: 280_000, dv00190: 0, gone: 1 }, LIST)).toEqual([
      { serviceId: 'dv00190', unitPriceVnd: 0 },
      { serviceId: 'dv00049', unitPriceVnd: 280_000 },
    ])
  })

  it('is digits, up to ten, with no zeros before them', () => {
    expect(['1.500.000', '0050000', '0', 'abc', '12345678901234'].map(digitsOf)).toEqual(['1500000', '50000', '0', '', '1234567890'])
  })

  it('the caret keeps the digits it had after it', () => {
    expect([caretIn('1.500.000', 0), caretIn('1.500.000', 3), caretIn('1.500.000', 4), caretIn('1.500.000', 9)]).toEqual([9, 6, 4, 0])
  })

  it('under 10.000 a zero may be missing; nothing for nothing', () => {
    expect([0, 800, 9_999, 10_000].map(looksShort)).toEqual([false, true, true, false])
  })

  it('has its VAT inside, as on an invoice', () => {
    expect([vatInside(500_000, 10), vatInside(50_000, 10), vatInside(0, 10)]).toEqual([45_455, 4_545, 0])
  })
})
