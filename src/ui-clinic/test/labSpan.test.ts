import { describe, expect, it } from 'vitest'

import { isReversed, shortcuts, spanAt, spanWords } from '../src/features/lab/span'

describe('the span of days the labo costs are for', () => {
  it('the shortcuts, also over the end of a year and in a short month', () => {
    expect(shortcuts('2027-01-31')).toEqual({
      thisMonth: { from: '2027-01-01', to: '2027-01-31' }, lastMonth: { from: '2026-12-01', to: '2026-12-31' },
      threeMonths: { from: '2026-11-01', to: '2027-01-31' }, thisYear: { from: '2027-01-01', to: '2027-12-31' },
    })
    expect(shortcuts('2028-03-31').lastMonth).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })

  it.each([
    [{ from: '2026-12-01', to: '2026-12-31' }, { key: 'span.month', from: '12/2026', to: '' }],
    [{ from: '2026-12-01', to: '2026-12-30' }, { key: 'span.both', from: '01/12/2026', to: '30/12/2026' }],
    [{ from: '2026-12-05', to: '' }, { key: 'span.from', from: '05/12/2026', to: '' }],
    [{ from: '2026-12-01', to: '' }, { key: 'span.from', from: '01/12/2026', to: '' }],
    [{ from: '', to: '2026-12-05' }, { key: 'span.to', from: '', to: '05/12/2026' }],
    [{ from: '', to: '' }, { key: 'span.all', from: '', to: '' }],
  ])('%j is said as %j', (span, words) => { expect(spanWords(span)).toEqual(words) })

  it('is read from the address: this month when it says nothing, and nothing that is not a day', () => {
    const at = (query: string) => spanAt(new URLSearchParams(query), '2026-12-30')
    expect(at('')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(at('from=&to=')).toEqual({ from: '', to: '' })
    expect(at('from=2026-10-05')).toEqual({ from: '2026-10-05', to: '' })
    expect(at('from=2026-02-30&to=soon')).toEqual({ from: '', to: '' })
  })

  it('knows when the first day is after the last', () => {
    expect(isReversed({ from: '2026-12-02', to: '2026-12-01' })).toBe(true)
    expect(isReversed({ from: '2026-12-01', to: '2026-12-01' })).toBe(false)
    expect(isReversed({ from: '2026-12-02', to: '' })).toBe(false)
  })
})
