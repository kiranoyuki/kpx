import { describe, expect, it } from 'vitest'

import { blankToUndefined, clockTime, idParam, isCalendarDate, optionalId, optionalText } from './fields.js'

describe('blankToUndefined', () => {
  it.each([[''], ['   '], [null]])('treats %j as not supplied', (value) => {
    expect(blankToUndefined(value)).toBeUndefined()
  })

  it.each([['x'], [0], [false]])('passes %j through', (value) => {
    expect(blankToUndefined(value)).toBe(value)
  })
})

describe('isCalendarDate', () => {
  it.each(['2026-01-31', '2028-02-29', '2026-12-01'])('accepts %s', (value) => {
    expect(isCalendarDate(value)).toBe(true)
  })

  it.each(['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-5', ''])(
    'refuses %j',
    (value) => {
      expect(isCalendarDate(value)).toBe(false)
    },
  )
})

describe('optional fields', () => {
  it('optionalId reads blank and null as absent, and trims a value', () => {
    expect(optionalId.parse('')).toBeUndefined()
    expect(optionalId.parse(null)).toBeUndefined()
    expect(optionalId.parse(' ch-01 ')).toBe('ch-01')
  })

  it('optionalText enforces its own maximum', () => {
    expect(optionalText(3).safeParse('abc').success).toBe(true)
    expect(optionalText(3).safeParse('abcd').success).toBe(false)
  })
})

describe('clockTime and idParam', () => {
  it.each([['09:30', true], ['23:59', true], ['24:00', false], ['9:30', false]])(
    'clockTime %s → %s',
    (value, ok) => {
      expect(clockTime.safeParse(value).success).toBe(ok)
    },
  )

  it('idParam refuses an empty id', () => {
    expect(idParam.safeParse({ id: '' }).success).toBe(false)
    expect(idParam.parse({ id: 'tp-01' })).toEqual({ id: 'tp-01' })
  })
})
