import { describe, expect, it } from 'vitest'

import { typedSearch } from '../src/shared/desk/format'

const options = [
  { label: 'Miếng trám cổ răng sâu tái phát', search: 'TCS ' }, { label: 'Răng thưa', search: 'RT ' }, { label: 'Lung lay', search: 'LL ' },
  { label: 'Răng sâu', search: 'S decay sâu răng' }, { label: 'Xoay gần', search: ' ' }, { label: 'Đã phục hồi', search: 'PH restored' },
]
const found = (typed: string) => options.filter((o) => typedSearch.filterOption(typed, o)).sort((a, b) => typedSearch.filterSort(a, b, { searchValue: typed })).map((o) => o.label)

describe('typing in a select', () => {
  it('needs no accents, and offers first the name it stands earliest in', () => {
    expect(found('rang sau')).toEqual(['Răng sâu', 'Miếng trám cổ răng sâu tái phát'])
    expect(found('răng sâu')[0]).toBe('Răng sâu')
    expect(found('da phuc')).toEqual(['Đã phục hồi'])
  })

  it('takes the letters on the chart and the other words for it', () => {
    expect(found('s')[0]).toBe('Răng sâu')
    expect(found('ll')).toEqual(['Lung lay'])
    expect(found('decay')).toEqual(['Răng sâu'])
  })

  it('keeps the order given while nothing is typed', () => {
    expect(found('')).toEqual(options.map((o) => o.label))
  })
})
