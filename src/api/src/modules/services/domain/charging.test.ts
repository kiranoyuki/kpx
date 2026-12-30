import { describe, expect, it } from 'vitest'

import { leftBy, nextCode } from './charging.js'

describe('leftBy', () => {
  it('is what was asked where teeth are chosen, a bridge for a bridge, and nothing elsewhere', () => {
    expect(leftBy('SingleTooth', 'FilledHere')).toBe('FilledHere')
    expect(leftBy('MultiTooth', null)).toBeNull()
    expect(leftBy('Bridge', null)).toBe('Bridge')
    expect(leftBy('Arch', 'Denture')).toBeNull()
  })

  it('a service counted as before keeps what it left: taking a bridge out leaves none', () => {
    expect(leftBy('Bridge', null, { scope: 'Bridge', leaves: null })).toBeNull()
    expect(leftBy('Bridge', null, { scope: 'SingleTooth', leaves: 'Crown' })).toBe('Bridge')
    expect(leftBy('SingleTooth', null, { scope: 'SingleTooth', leaves: 'Crown' })).toBeNull()
  })
})

describe('nextCode', () => {
  it('goes on from the clinic’s last SV number, whatever else is there', () => {
    expect(nextCode(['DV00291', 'SV000293', 'SV000350', 'SV-9', 'NHA999999'])).toBe('SV000351')
    expect(nextCode([])).toBe('SV000001')
  })
})
