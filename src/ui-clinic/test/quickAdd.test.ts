import { describe, expect, it } from 'vitest'

import type { Service } from '../src/features/planning/services'
import { leaderOf, saysEnough } from '../src/features/treatment/quickAdd'
import type { StaffPerson } from '../src/shared/desk/api'

const service = (toothScope: string, isSpecial = false) => ({ id: 's', toothScope, isSpecial }) as unknown as Service
const person = (userId: string, role: string, working = true) => ({ userId, role, working }) as unknown as StaffPerson

describe('one press says enough', () => {
  it('for one tooth, and for the whole mouth or a visit', () => {
    expect(saysEnough(service('SingleTooth'), ['46'], undefined)).toBe(true)
    expect(saysEnough(service('FullMouth'), [], undefined)).toBe(true)
    expect(saysEnough(service('None'), [], undefined)).toBe(true)
  })
  it('not when a tooth, a bridge, a jaw or a number is still to be given', () => {
    expect(saysEnough(service('SingleTooth'), [], undefined)).toBe(false)
    expect(saysEnough(service('Bridge'), ['46'], undefined)).toBe(false)
    expect(saysEnough(service('Arch'), [], undefined)).toBe(false)
    expect(saysEnough(service('Quantity'), [], undefined)).toBe(false)
  })
  it('not for a special service, until the plan holds the reason for it', () => {
    expect(saysEnough(service('SingleTooth', true), ['46'], undefined)).toBe(false)
    expect(saysEnough(service('SingleTooth', true), ['46'], { justification: null })).toBe(false)
    expect(saysEnough(service('SingleTooth', true), ['46'], { justification: 'Lost tooth' })).toBe(true)
  })
})

describe('who leads the plan that is made', () => {
  const people = [person('nurse', 'Assistant'), person('first', 'Doctor'), person('second', 'Doctor'), person('left', 'Doctor', false)]
  it('the doctor who found it, or the first one working', () => {
    expect(leaderOf(people, { observedById: 'second' })?.userId).toBe('second')
    expect(leaderOf(people, { observedById: 'left' })?.userId).toBe('first')
    expect(leaderOf(people, { observedById: 'nurse' })?.userId).toBe('first')
    expect(leaderOf(people, undefined)?.userId).toBe('first')
  })
})
