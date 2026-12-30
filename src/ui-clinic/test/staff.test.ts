import { describe, expect, it } from 'vitest'

import { findStaff, oddLength, sameNumber } from '../src/features/staff/staff'

const STAFF = [
  { id: 'a', fullName: 'Đỗ Văn Nam', phone: '0901234505', role: 'Assistant' as const },
  { id: 'b', fullName: 'Phạm Thu Hà', phone: '0901 234 504', role: 'Receptionist' as const },
  { id: 'c', fullName: 'Pham Thu Ha', phone: '0901234504', role: 'Receptionist' as const },
]
const ids = (typed: string, role: string | null = null) => findStaff(STAFF, typed, role).map((s) => s.id)

describe('finding someone on the staff list', () => {
  it('by name without accents, in any order of the words, or by phone', () => {
    expect(ids('ha pham')).toEqual(['b', 'c'])
    expect(ids('do')).toEqual(['a'])
    expect(ids('0901 234 505')).toEqual(['a'])
    expect(ids('')).toEqual(['a', 'b', 'c'])
    expect(ids('', 'Receptionist')).toEqual(['b', 'c'])
    expect(ids('nobody')).toEqual([])
  })

  it('tells of someone else with the same number, however it is spaced', () => {
    expect(sameNumber(STAFF, '0901234504', 'b')?.id).toBe('c')
    expect(sameNumber(STAFF, '0901234505', 'a')).toBeUndefined()
    expect(sameNumber(STAFF, '')).toBeUndefined()
    expect(sameNumber(STAFF, undefined)).toBeUndefined()
  })

  it('asks about a number that does not have ten digits', () => {
    expect(oddLength('0901 234 505')).toBeUndefined()
    expect(oddLength('')).toBeUndefined()
    expect(oddLength('090123450')).toBe(9)
  })
})
